import type {
  EmbeddingPair,
  EmbeddingSignals,
  EmotionSignal,
  Experience,
  ExperienceEmbedding,
  NoveltySignal,
  SignalConfidence,
  TopicCluster,
} from '@/types/analysis';
import { projectEmbeddings } from '@/lib/vectorProjection';
import {
  experienceCategories,
  experienceTitle,
} from '@/lib/experienceUtils';

/**
 * Embeddingベクトルから、類似度・話題クラスター・新しさを作る純粋ロジック。
 * 類似度は「意味の近さ」の目安であり、発見の正しさや人格・能力の判定ではない。
 */

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Number(value.toFixed(3));
}

function experienceDate(experience: Experience): Date {
  for (const raw of [experience.date, experience.createdAt]) {
    if (!raw) continue;
    const date = new Date(raw.length <= 10 ? `${raw}T00:00:00` : raw);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return new Date();
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return clamp(dot / Math.sqrt(normA * normB), -1, 1);
}

function normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

function centroid(vectors: number[][]): number[] {
  if (vectors.length === 0) return [];
  // 次元が混ざった場合もNaNを作らないよう、最も短い次元へそろえる。
  const dimensions = Math.min(...vectors.map((vector) => vector.length));
  const result = Array.from({ length: dimensions }, () => 0);
  vectors.forEach((vector) => {
    const normalized = normalize(vector.slice(0, dimensions));
    normalized.forEach((value, index) => {
      result[index] += value / vectors.length;
    });
  });
  return normalize(result);
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('::');
}

function ratingDifference(a: Experience, b: Experience): number {
  const keys = ['fun', 'difficulty', 'retry', 'initiative'] as const;
  return Math.max(
    0,
    ...keys.map((key) => {
      const left = a.ratings?.[key];
      const right = b.ratings?.[key];
      return typeof left === 'number' && typeof right === 'number'
        ? Math.abs(left - right)
        : 0;
    }),
  );
}

export interface EmbeddingComputation {
  signals: EmbeddingSignals;
  topics: TopicCluster[];
  novelty: NoveltySignal[];
}

export function buildEmbeddingComputation(
  experiences: Experience[],
  embeddings: ExperienceEmbedding[],
  emotions: EmotionSignal[],
): EmbeddingComputation {
  const embeddingById = new Map(
    embeddings.map((embedding) => [embedding.experienceId, embedding]),
  );
  const usable = experiences.filter((experience) =>
    embeddingById.has(experience.id),
  );
  const emotionById = new Map(
    emotions.map((signal) => [signal.experienceId, signal]),
  );

  const rawPairs: Array<{
    a: Experience;
    b: Experience;
    similarity: number;
  }> = [];
  for (let i = 0; i < usable.length; i += 1) {
    for (let j = i + 1; j < usable.length; j += 1) {
      const a = usable[i];
      const b = usable[j];
      rawPairs.push({
        a,
        b,
        similarity: cosineSimilarity(
          embeddingById.get(a.id)!.vector,
          embeddingById.get(b.id)!.vector,
        ),
      });
    }
  }
  rawPairs.sort((a, b) => b.similarity - a.similarity);

  const relatedByExperience: EmbeddingSignals['relatedByExperience'] = {};
  usable.forEach((experience) => {
    relatedByExperience[experience.id] = rawPairs
      .filter(
        (pair) => pair.a.id === experience.id || pair.b.id === experience.id,
      )
      .map((pair) => ({
        experienceId: pair.a.id === experience.id ? pair.b.id : pair.a.id,
        similarity: round(pair.similarity),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 3);
  });

  const toPair = (
    pair: (typeof rawPairs)[number],
    relation: EmbeddingPair['relation'],
    reason: string,
  ): EmbeddingPair => ({
    aExperienceId: pair.a.id,
    bExperienceId: pair.b.id,
    similarity: round(pair.similarity),
    relation,
    reason,
  });

  const closePairs = rawPairs
    .filter((pair) => pair.similarity >= 0.45)
    .slice(0, 8)
    .map((pair) =>
      toPair(pair, 'close', '意味の近さが高く、共通点の候補です。'),
    );
  if (closePairs.length === 0 && rawPairs[0]) {
    closePairs.push(
      toPair(
        rawPairs[0],
        'close',
        '今回の経験の中では最も意味が近い組み合わせです。',
      ),
    );
  }
  const closeKeys = new Set(
    closePairs.map((pair) => pairKey(pair.aExperienceId, pair.bExperienceId)),
  );

  const distantPairs = rawPairs
    .filter(
      (pair) =>
        !closeKeys.has(pairKey(pair.a.id, pair.b.id)) &&
        pair.similarity >= 0.18 &&
        pair.similarity < 0.45,
    )
    .sort(
      (a, b) =>
        Math.abs(a.similarity - 0.32) - Math.abs(b.similarity - 0.32),
    )
    .slice(0, 6)
    .map((pair) =>
      toPair(
        pair,
        'distant',
        '少し離れているため、意外なつながりの候補です。',
      ),
    );

  const contrastPairs = rawPairs
    .map((pair) => {
      const emotionA = emotionById.get(pair.a.id);
      const emotionB = emotionById.get(pair.b.id);
      const emotionDifference =
        emotionA && emotionB
          ? Math.abs(emotionA.valence - emotionB.valence)
          : 0;
      return {
        pair,
        emotionDifference,
        ratingDifference: ratingDifference(pair.a, pair.b),
      };
    })
    .filter(
      (item) =>
        item.pair.similarity >= 0.32 &&
        (item.emotionDifference >= 0.7 || item.ratingDifference >= 3),
    )
    .sort(
      (a, b) =>
        b.emotionDifference + b.ratingDifference / 4 -
        (a.emotionDifference + a.ratingDifference / 4),
    )
    .slice(0, 6)
    .map((item) =>
      toPair(
        item.pair,
        'contrast',
        item.emotionDifference >= 0.7
          ? '意味は近い一方で、感情の推定が対照的です。'
          : '意味は近い一方で、評価が対照的です。',
      ),
    );

  const classified = new Map<string, EmbeddingPair>();
  [...closePairs, ...distantPairs, ...contrastPairs].forEach((pair) => {
    const key = pairKey(pair.aExperienceId, pair.bExperienceId);
    if (!classified.has(key)) classified.set(key, pair);
  });
  const pairs = rawPairs.map((pair) => {
    const existing = classified.get(pairKey(pair.a.id, pair.b.id));
    if (existing) return existing;
    return toPair(
      pair,
      pair.similarity >= 0.45 ? 'close' : 'distant',
      pair.similarity >= 0.45
        ? '意味の近さが高い組み合わせです。'
        : '意味の距離を測った組み合わせです。',
    );
  });

  const topics = buildEmbeddingTopics(usable, embeddingById, rawPairs);
  const novelty = buildEmbeddingNovelty(usable, embeddingById, relatedByExperience);
  const first = embeddings[0];

  return {
    signals: {
      model: first?.model ?? '',
      dimensions: first?.dimensions ?? 0,
      source: 'embedding',
      pairs,
      closePairs,
      distantPairs,
      contrastPairs,
      relatedByExperience,
      projection: projectEmbeddings(
        usable
          .map((experience) => embeddingById.get(experience.id))
          .filter((e): e is ExperienceEmbedding => Boolean(e)),
        topics,
      ),
    },
    topics,
    novelty,
  };
}

function buildEmbeddingTopics(
  experiences: Experience[],
  embeddingById: Map<string, ExperienceEmbedding>,
  rawPairs: Array<{ a: Experience; b: Experience; similarity: number }>,
): TopicCluster[] {
  if (experiences.length === 0) return [];

  // 各経験の最寄りが十分近い場合と、絶対的に近い場合を辺にする。
  // 閾値だけで孤立させず、相対順位も使う。
  const nearest = new Map<string, number>();
  rawPairs.forEach((pair) => {
    nearest.set(
      pair.a.id,
      Math.max(nearest.get(pair.a.id) ?? -1, pair.similarity),
    );
    nearest.set(
      pair.b.id,
      Math.max(nearest.get(pair.b.id) ?? -1, pair.similarity),
    );
  });

  const adjacency = new Map<string, Set<string>>(
    experiences.map((experience) => [experience.id, new Set<string>()]),
  );
  rawPairs.forEach((pair) => {
    const isNearestForEither =
      pair.similarity >= (nearest.get(pair.a.id) ?? 1) - 0.0001 ||
      pair.similarity >= (nearest.get(pair.b.id) ?? 1) - 0.0001;
    if (pair.similarity >= 0.5 || (pair.similarity >= 0.38 && isNearestForEither)) {
      adjacency.get(pair.a.id)?.add(pair.b.id);
      adjacency.get(pair.b.id)?.add(pair.a.id);
    }
  });

  const byId = new Map(experiences.map((experience) => [experience.id, experience]));
  const visited = new Set<string>();
  const components: Experience[][] = [];
  experiences.forEach((experience) => {
    if (visited.has(experience.id)) return;
    const stack = [experience.id];
    const component: Experience[] = [];
    visited.add(experience.id);
    while (stack.length > 0) {
      const id = stack.pop()!;
      const current = byId.get(id);
      if (current) component.push(current);
      adjacency.get(id)?.forEach((nextId) => {
        if (!visited.has(nextId)) {
          visited.add(nextId);
          stack.push(nextId);
        }
      });
    }
    components.push(component);
  });

  return components
    .map((component, index) => {
      const sorted = [...component].sort(
        (a, b) => experienceDate(a).getTime() - experienceDate(b).getTime(),
      );
      const vectors = sorted.map(
        (experience) => embeddingById.get(experience.id)!.vector,
      );
      const center = centroid(vectors);
      const representative = [...sorted]
        .sort(
          (a, b) =>
            cosineSimilarity(embeddingById.get(b.id)!.vector, center) -
            cosineSimilarity(embeddingById.get(a.id)!.vector, center),
        )
        .slice(0, 3);
      const pairSimilarities: number[] = [];
      for (let i = 0; i < vectors.length; i += 1) {
        for (let j = i + 1; j < vectors.length; j += 1) {
          pairSimilarities.push(cosineSimilarity(vectors[i], vectors[j]));
        }
      }
      const categoryCounts = new Map<string, number>();
      sorted.forEach((experience) => {
        experienceCategories(experience).forEach((category) => {
          categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
        });
      });
      const categoryRanking = [...categoryCounts.entries()].sort(
        (a, b) => b[1] - a[1],
      );
      const mainCategory =
        categoryRanking[0] && categoryRanking[0][1] >= 2
          ? categoryRanking[0][0]
          : undefined;
      const representativeTitle = experienceTitle(representative[0]);
      const label =
        sorted.length === 1
          ? `まだつながっていない経験：${representativeTitle}`
          : mainCategory
            ? `${mainCategory}に近いまとまり`
            : `「${representativeTitle}」に近いまとまり`;
      const keywords = [
        ...new Set([
          ...categoryCounts.keys(),
          ...representative.map((experience) => experienceTitle(experience)),
        ]),
      ].slice(0, 5);

      return {
        id: `embedding-topic-${index + 1}`,
        label,
        experienceIds: sorted.map((experience) => experience.id),
        representativeExperienceIds: representative.map(
          (experience) => experience.id,
        ),
        keywords,
        averageSimilarity:
          pairSimilarities.length > 0
            ? round(
                pairSimilarities.reduce((sum, value) => sum + value, 0) /
                  pairSimilarities.length,
              )
            : undefined,
        firstSeenAt: dateKey(experienceDate(sorted[0])),
        lastSeenAt: dateKey(experienceDate(sorted[sorted.length - 1])),
        source: 'embedding' as const,
        confidence: (sorted.length >= 3 ? '中' : '低') as SignalConfidence,
      };
    })
    .sort((a, b) => b.experienceIds.length - a.experienceIds.length);
}

function buildEmbeddingNovelty(
  experiences: Experience[],
  embeddingById: Map<string, ExperienceEmbedding>,
  relatedByExperience: EmbeddingSignals['relatedByExperience'],
): NoveltySignal[] {
  if (experiences.length < 3) return [];
  const center = centroid(
    experiences.map((experience) => embeddingById.get(experience.id)!.vector),
  );

  return experiences
    .map((experience) => {
      const centerSimilarity = cosineSimilarity(
        embeddingById.get(experience.id)!.vector,
        center,
      );
      const nearestSimilarity =
        relatedByExperience[experience.id]?.[0]?.similarity ?? -1;
      const noveltyScore = clamp(
        (0.78 - centerSimilarity) * 0.75 +
          Math.max(0, 0.45 - nearestSimilarity) * 0.45,
        0,
        1,
      );
      const reasons: string[] = [];
      if (centerSimilarity < 0.55) {
        reasons.push(
          `全経験の中心との意味の近さが ${centerSimilarity.toFixed(2)} と離れている`,
        );
      }
      if (nearestSimilarity < 0.38) {
        reasons.push(
          `最も近い経験でも意味の近さが ${nearestSimilarity.toFixed(2)}`,
        );
      }
      return {
        experienceId: experience.id,
        noveltyScore: round(noveltyScore),
        reasons,
        nearestExperienceIds: (relatedByExperience[experience.id] ?? []).map(
          (related) => related.experienceId,
        ),
        confidence: (experiences.length >= 6 ? '中' : '低') as SignalConfidence,
        method: 'embedding-distance' as const,
      };
    })
    .filter((signal) => signal.noveltyScore >= 0.22 && signal.reasons.length > 0)
    .sort((a, b) => b.noveltyScore - a.noveltyScore)
    .slice(0, 3);
}

export function fallbackEmbeddingSignals(reason: string): EmbeddingSignals {
  return {
    model: '',
    dimensions: 0,
    source: 'fallback',
    pairs: [],
    closePairs: [],
    distantPairs: [],
    contrastPairs: [],
    relatedByExperience: {},
    fallbackReason: reason,
  };
}
