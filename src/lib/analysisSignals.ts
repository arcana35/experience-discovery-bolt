import type {
  AnalysisSignals,
  Discovery,
  EmotionSignal,
  Experience,
  ExperienceEmbedding,
  NoveltySignal,
  SignalConfidence,
  TimeBucket,
  TimeSignal,
  TopicCluster,
} from '@/types/analysis';
import {
  buildEmbeddingComputation,
  fallbackEmbeddingSignals,
} from '@/lib/embeddingSignals';
import { experienceCategories, experienceText } from '@/lib/experienceUtils';

/**
 * 分析シグナル生成。
 *
 * 感情・時系列は軽量ルール、話題・新しさ・意味の近さはEmbeddingが使える時に
 * Embedding版へ差し替える。Embedding失敗時はカテゴリ・キーワード判定へ戻る。
 * このファイル自体は外部送信を行わない。
 */

interface TopicDefinition {
  id: string;
  label: string;
  keywords: string[];
  categories: string[];
}

const TOPIC_DEFINITIONS: TopicDefinition[] = [
  {
    id: 'time-schedule',
    label: '時間・予定',
    keywords: ['時間', '期限', '締切', '予定', '忘れ', '遅れ', '間に合', '調整', 'スケジュール'],
    categories: [],
  },
  {
    id: 'making-improving',
    label: '制作・改善',
    keywords: ['作', '開発', 'デザイン', '改善', '作り直', '整理', '企画', 'アプリ', '可視化', 'マニュアル'],
    categories: ['仕事'],
  },
  {
    id: 'learning-exploring',
    label: '学び・探索',
    keywords: ['学', '読書', '旅', '写真', '新しい', '知ら', '独学', '技術', '発見'],
    categories: ['学び', '旅'],
  },
  {
    id: 'people-dialogue',
    label: '人との関わり',
    keywords: ['友達', '友人', '相談', '一緒', '協力', '意見', '対話', '学生', '新人', '実行委員'],
    categories: ['人間関係', 'イベント'],
  },
  {
    id: 'challenge-change',
    label: '挑戦・変化',
    keywords: ['挑戦', '始め', '最初は', '怖', '気づ', '変わ', '代替', '乗り切', 'できるよう'],
    categories: ['挑戦'],
  },
  {
    id: 'daily-life',
    label: '日常・暮らし',
    keywords: ['買い物', 'カップ麺', '料理', '掃除', '部屋', 'お金', '支出', '日常'],
    categories: [],
  },
];

const EMOTION_RULES: Array<{
  label: string;
  pattern: RegExp;
  valence: number;
  arousal: number;
}> = [
  { label: '楽しさ', pattern: /楽し|おもしろ|面白|ワクワク/, valence: 0.8, arousal: 0.65 },
  { label: '嬉しさ', pattern: /嬉し|うれし|喜び|良かった|よかった/, valence: 0.8, arousal: 0.55 },
  { label: '達成感', pattern: /できた|乗り切|実施できた|半分になった|公開/, valence: 0.7, arousal: 0.5 },
  { label: '安心', pattern: /ほっと|安心|落ち着/, valence: 0.45, arousal: 0.2 },
  { label: '意欲', pattern: /もっとやりたい|続けたい|挑戦したい|始めたい/, valence: 0.65, arousal: 0.7 },
  { label: '不安', pattern: /不安|心配|怖|恐/, valence: -0.65, arousal: 0.7 },
  { label: '焦り', pattern: /焦|期限|締切|間に合|遅れ|過ぎてしまった/, valence: -0.6, arousal: 0.8 },
  { label: '大変さ', pattern: /大変|難し|苦手|困|しんど|つら/, valence: -0.55, arousal: 0.55 },
  { label: '悔しさ', pattern: /悔し|残念|失敗|できなかった/, valence: -0.65, arousal: 0.65 },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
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

function sortedByDate(experiences: Experience[]): Experience[] {
  return [...experiences].sort(
    (a, b) => experienceDate(a).getTime() - experienceDate(b).getTime(),
  );
}

function ratingToValence(value?: number): number | null {
  if (typeof value !== 'number') return null;
  return clamp((value - 3) / 2, -1, 1);
}

export function buildEmotionSignal(experience: Experience): EmotionSignal {
  const text = experienceText(experience);
  const matched = EMOTION_RULES.filter((rule) => rule.pattern.test(text));
  const labels = matched.map((rule) => rule.label);
  const evidence = matched.map((rule) => `文章に「${rule.label}」の手がかり`);

  const ratingValues: number[] = [];
  const fun = ratingToValence(experience.ratings?.fun);
  const retry = ratingToValence(experience.ratings?.retry);
  const difficulty = experience.ratings?.difficulty;
  if (fun !== null) {
    ratingValues.push(fun);
    evidence.push(`楽しさ評価 ${experience.ratings?.fun}/5`);
  }
  if (retry !== null) {
    ratingValues.push(retry * 0.7);
    evidence.push(`また挑戦したい度 ${experience.ratings?.retry}/5`);
  }
  if (typeof difficulty === 'number') {
    ratingValues.push(-clamp((difficulty - 3) / 4, -0.5, 0.5));
    evidence.push(`難しさ評価 ${difficulty}/5`);
  }

  const followUpFeeling = experience.answers?.followUps?.feeling;
  if (followUpFeeling) {
    evidence.push(`終わったあとの気持ち「${followUpFeeling}」`);
    if (/楽し|ほっと|もっと/.test(followUpFeeling)) ratingValues.push(0.65);
    if (/悔し/.test(followUpFeeling)) ratingValues.push(-0.65);
  }

  const textValence = average(matched.map((rule) => rule.valence));
  const ratingValence = average(ratingValues);
  const valence =
    textValence !== null && ratingValence !== null
      ? textValence * 0.55 + ratingValence * 0.45
      : (textValence ?? ratingValence ?? 0);

  const textArousal = average(matched.map((rule) => rule.arousal));
  const ratingArousal =
    typeof difficulty === 'number'
      ? clamp(Math.abs(difficulty - 3) / 2, 0, 1)
      : null;
  const arousal =
    textArousal !== null && ratingArousal !== null
      ? textArousal * 0.7 + ratingArousal * 0.3
      : (textArousal ?? ratingArousal ?? 0.25);

  const source: EmotionSignal['source'] =
    matched.length > 0 && ratingValues.length > 0
      ? 'rating+text-rule'
      : ratingValues.length > 0
        ? 'rating'
        : 'text-rule';

  const confidence: SignalConfidence =
    evidence.length >= 3 ? '中' : evidence.length >= 1 ? '低' : '低';

  return {
    experienceId: experience.id,
    valence: Number(clamp(valence, -1, 1).toFixed(2)),
    arousal: Number(clamp(arousal, 0, 1).toFixed(2)),
    labels: labels.length > 0 ? labels : ['はっきりした感情語なし'],
    confidence,
    source,
    evidence,
  };
}

function topicScore(
  experience: Experience,
  definition: TopicDefinition,
): { score: number; keywords: string[] } {
  const text = experienceText(experience);
  const keywords = definition.keywords.filter((keyword) => text.includes(keyword));
  const categories = experienceCategories(experience);
  const categoryHits = definition.categories.filter((category) =>
    categories.includes(category),
  );
  return {
    score: keywords.length + categoryHits.length * 1.5,
    keywords: [...keywords, ...categoryHits],
  };
}

export function buildTopicClusters(experiences: Experience[]): TopicCluster[] {
  const sorted = sortedByDate(experiences);
  return TOPIC_DEFINITIONS.flatMap((definition) => {
    const scored = sorted
      .map((experience) => ({
        experience,
        ...topicScore(experience, definition),
      }))
      .filter((item) => item.score > 0);
    if (scored.length === 0) return [];

    const keywords = [...new Set(scored.flatMap((item) => item.keywords))];
    const representative = [...scored]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((item) => item.experience.id);

    return [
      {
        id: definition.id,
        label: definition.label,
        experienceIds: scored.map((item) => item.experience.id),
        representativeExperienceIds: representative,
        keywords,
        firstSeenAt: dateKey(experienceDate(scored[0].experience)),
        lastSeenAt: dateKey(
          experienceDate(scored[scored.length - 1].experience),
        ),
        source: 'category-keyword' as const,
        confidence: (scored.length >= 3 ? '中' : '低') as SignalConfidence,
      },
    ];
  }).sort((a, b) => b.experienceIds.length - a.experienceIds.length);
}

function startOfWeek(date: Date): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);
  return result;
}

function buildBuckets(
  experiences: Experience[],
  emotions: EmotionSignal[],
  period: 'week' | 'month',
): TimeBucket[] {
  const emotionById = new Map(emotions.map((signal) => [signal.experienceId, signal]));
  const buckets = new Map<string, Experience[]>();

  sortedByDate(experiences).forEach((experience) => {
    const date = experienceDate(experience);
    const start =
      period === 'week'
        ? startOfWeek(date)
        : new Date(date.getFullYear(), date.getMonth(), 1);
    const key = dateKey(start);
    buckets.set(key, [...(buckets.get(key) ?? []), experience]);
  });

  return [...buckets.entries()].map(([startAt, items]) => {
    const date = new Date(`${startAt}T00:00:00`);
    const label =
      period === 'week'
        ? `${date.getMonth() + 1}/${date.getDate()}の週`
        : `${date.getFullYear()}年${date.getMonth() + 1}月`;
    return {
      startAt,
      label,
      count: items.length,
      averageValence: average(
        items
          .map((item) => emotionById.get(item.id)?.valence)
          .filter((value): value is number => typeof value === 'number'),
      ),
      experienceIds: items.map((item) => item.id),
    };
  });
}

export function buildTimeSignals(
  experiences: Experience[],
  topics: TopicCluster[],
): TimeSignal[] {
  if (experiences.length === 0) return [];
  const sorted = sortedByDate(experiences);
  const latest = experienceDate(sorted[sorted.length - 1]).getTime();
  const earliest = experienceDate(sorted[0]).getTime();
  const spanDays = Math.max(0, Math.round((latest - earliest) / 86_400_000));
  const recentStart = latest - 30 * 86_400_000;
  const previousStart = latest - 60 * 86_400_000;
  const byId = new Map(experiences.map((experience) => [experience.id, experience]));
  const enoughData = experiences.length >= 4 && spanDays >= 14;

  return topics.map((topic) => {
    const items = topic.experienceIds
      .map((id) => byId.get(id))
      .filter((experience): experience is Experience => Boolean(experience));
    const recentCount = items.filter(
      (experience) => experienceDate(experience).getTime() > recentStart,
    ).length;
    const previousCount = items.filter((experience) => {
      const time = experienceDate(experience).getTime();
      return time > previousStart && time <= recentStart;
    }).length;

    let trend: TimeSignal['trend'] = 'insufficient-data';
    if (enoughData && recentCount + previousCount > 0) {
      if (previousCount === 0 && recentCount > 0) trend = 'new';
      else if (recentCount === 0 && previousCount > 0) trend = 'resolved';
      else if (recentCount > previousCount) trend = 'increasing';
      else if (recentCount < previousCount) trend = 'decreasing';
      else trend = 'stable';
    }

    const durationDays =
      items.length === 0
        ? 0
        : Math.max(
            0,
            Math.round(
              (experienceDate(items[items.length - 1]).getTime() -
                experienceDate(items[0]).getTime()) /
                86_400_000,
            ),
          );

    return {
      topicId: topic.id,
      label: topic.label,
      recentCount,
      previousCount,
      trend,
      firstSeenAt: topic.firstSeenAt,
      lastSeenAt: topic.lastSeenAt,
      durationDays,
      evidenceExperienceIds: topic.experienceIds,
      confidence: enoughData && items.length >= 3 ? '中' : '低',
      note:
        trend === 'insufficient-data'
          ? '経験数・期間・直近の件数が少ないため、変化とは断定せず件数だけを示しています。'
          : '直近30日と、その前30日の件数を比べています。',
    };
  });
}

function keywordSet(experience: Experience): Set<string> {
  const text = experienceText(experience);
  const keywords = TOPIC_DEFINITIONS.flatMap((definition) =>
    definition.keywords.filter((keyword) => text.includes(keyword)),
  );
  return new Set([...keywords, ...experienceCategories(experience)]);
}

export function relatedness(a: Experience, b: Experience): number {
  const left = keywordSet(a);
  const right = keywordSet(b);
  if (left.size === 0 || right.size === 0) return 0;
  const intersection = [...left].filter((keyword) => right.has(keyword)).length;
  const union = new Set([...left, ...right]).size;
  return Number((intersection / union).toFixed(2));
}

export function buildNoveltySignals(
  experiences: Experience[],
  emotions: EmotionSignal[],
  topics: TopicCluster[],
): NoveltySignal[] {
  if (experiences.length < 3) return [];
  const emotionById = new Map(emotions.map((signal) => [signal.experienceId, signal]));
  const averageValence = average(emotions.map((signal) => signal.valence)) ?? 0;
  const averageArousal = average(emotions.map((signal) => signal.arousal)) ?? 0;
  const categoryCounts = new Map<string, number>();
  experiences.forEach((experience) => {
    experienceCategories(experience).forEach((category) => {
      categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    });
  });
  const topicCounts = new Map(
    topics.map((topic) => [topic.id, topic.experienceIds.length]),
  );
  const sorted = sortedByDate(experiences);
  const latestTime = experienceDate(sorted[sorted.length - 1]).getTime();

  return experiences
    .map((experience) => {
      const reasons: string[] = [];
      let score = 0;
      const categories = experienceCategories(experience);
      const rareCategories = categories.filter(
        (category) => (categoryCounts.get(category) ?? 0) <= 1,
      );
      if (rareCategories.length > 0) {
        score += 0.3;
        reasons.push(`カテゴリ「${rareCategories.join('、')}」は他の経験に少ない`);
      }

      const ownTopics = topics.filter((topic) =>
        topic.experienceIds.includes(experience.id),
      );
      const rareTopics = ownTopics.filter(
        (topic) => (topicCounts.get(topic.id) ?? 0) <= 1,
      );
      if (rareTopics.length > 0) {
        score += 0.3;
        reasons.push(`話題「${rareTopics.map((topic) => topic.label).join('、')}」が新しい`);
      }

      const emotion = emotionById.get(experience.id);
      if (emotion) {
        const emotionDistance =
          Math.abs(emotion.valence - averageValence) / 2 +
          Math.abs(emotion.arousal - averageArousal) / 2;
        if (emotionDistance >= 0.35) {
          score += clamp(emotionDistance, 0, 0.3);
          reasons.push('感情の推定が他の経験と離れている');
        }
      }

      const ratings = Object.values(experience.ratings ?? {}).filter(
        (value): value is number => typeof value === 'number',
      );
      if (ratings.some((value) => value <= 1 || value >= 5)) {
        score += 0.1;
        reasons.push('評価に強い偏りがある');
      }

      const ageDays = (latestTime - experienceDate(experience).getTime()) / 86_400_000;
      if (ageDays <= 30 && score > 0) {
        score += 0.1;
        reasons.push('最近の経験である');
      }

      const nearestExperienceIds = experiences
        .filter((other) => other.id !== experience.id)
        .map((other) => ({ id: other.id, score: relatedness(experience, other) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((item) => item.id);

      return {
        experienceId: experience.id,
        noveltyScore: Number(clamp(score, 0, 1).toFixed(2)),
        reasons,
        nearestExperienceIds,
        confidence: (experiences.length >= 6 ? '中' : '低') as SignalConfidence,
        method: 'category-keyword-rating' as const,
      };
    })
    .filter((signal) => signal.noveltyScore >= 0.3 && signal.reasons.length > 0)
    .sort((a, b) => b.noveltyScore - a.noveltyScore)
    .slice(0, 3);
}

export interface BuildAnalysisSignalsOptions {
  embeddings?: ExperienceEmbedding[];
  embeddingFallbackReason?: string;
}

export function buildAnalysisSignals(
  experiences: Experience[],
  options: BuildAnalysisSignalsOptions = {},
): AnalysisSignals {
  const emotions = experiences.map(buildEmotionSignal);
  const embeddings = options.embeddings ?? [];
  const hasEmbeddings =
    experiences.length > 0 &&
    experiences.every((experience) =>
      embeddings.some((embedding) => embedding.experienceId === experience.id),
    );

  if (hasEmbeddings) {
    const computation = buildEmbeddingComputation(
      experiences,
      embeddings,
      emotions,
    );
    return {
      emotions,
      weekly: buildBuckets(experiences, emotions, 'week'),
      monthly: buildBuckets(experiences, emotions, 'month'),
      timeTopics: buildTimeSignals(experiences, computation.topics),
      novelty: computation.novelty,
      topics: computation.topics,
      generatedAt: new Date().toISOString(),
      method: 'embedding+lightweight-rules',
      embedding: computation.signals,
      limitations: [
        '感情は評価と文章中の手がかりからの推定で、断定ではありません。',
        '意味の近さはEmbeddingのcosine similarityで、発見の正しさや人格・能力の判定ではありません。',
        '話題名は代表経験とカテゴリからの仮ラベルです。',
        '経験数が少ない時は、時系列の変化を断定しません。',
      ],
    };
  }

  const topics = buildTopicClusters(experiences);
  return {
    emotions,
    weekly: buildBuckets(experiences, emotions, 'week'),
    monthly: buildBuckets(experiences, emotions, 'month'),
    timeTopics: buildTimeSignals(experiences, topics),
    novelty: buildNoveltySignals(experiences, emotions, topics),
    topics,
    generatedAt: new Date().toISOString(),
    method: 'lightweight-rules',
    embedding: options.embeddingFallbackReason
      ? fallbackEmbeddingSignals(options.embeddingFallbackReason)
      : undefined,
    limitations: [
      '感情は評価と文章中の手がかりからの推定で、断定ではありません。',
      options.embeddingFallbackReason
        ? 'Embeddingを使えなかったため、話題と新しさはカテゴリ・キーワード中心の仮判定です。'
        : '話題と新しさはカテゴリ・キーワード中心の仮判定です。分析を実行するとEmbeddingで意味の近さを計算します。',
      '経験数が少ない時は、時系列の変化を断定しません。',
    ],
  };
}

function trendLabel(signal?: TimeSignal): string | undefined {
  if (!signal) return undefined;
  const labels: Record<TimeSignal['trend'], string> = {
    increasing: `${signal.label}は直近30日で増えています（${signal.previousCount}件→${signal.recentCount}件）`,
    stable: `${signal.label}は直近30日も同じくらいの件数です（${signal.recentCount}件）`,
    decreasing: `${signal.label}は直近30日で減っています（${signal.previousCount}件→${signal.recentCount}件）`,
    new: `${signal.label}は直近30日に新しく現れています（${signal.recentCount}件）`,
    resolved: `${signal.label}は直近30日に記録がありません（前期間${signal.previousCount}件）`,
    'insufficient-data': `${signal.label}は${signal.evidenceExperienceIds.length}件ありますが、変化を判断するには材料が少なめです`,
  };
  return labels[signal.trend];
}

export function attachSignalsToDiscoveries(
  discoveries: Discovery[],
  experiences: Experience[],
  signals: AnalysisSignals,
): Discovery[] {
  const byId = new Map(experiences.map((experience) => [experience.id, experience]));
  const emotionById = new Map(signals.emotions.map((signal) => [signal.experienceId, signal]));
  const noveltyById = new Map(signals.novelty.map((signal) => [signal.experienceId, signal]));

  return discoveries.map((discovery) => {
    const evidence = discovery.evidenceExperienceIds
      .map((id) => byId.get(id))
      .filter((experience): experience is Experience => Boolean(experience));
    const pairScores: number[] = [];
    const semanticPairScores: number[] = [];
    const semanticByPair = new Map(
      (signals.embedding?.pairs ?? []).map((pair) => [
        [pair.aExperienceId, pair.bExperienceId].sort().join('::'),
        pair.similarity,
      ]),
    );
    for (let i = 0; i < evidence.length; i += 1) {
      for (let j = i + 1; j < evidence.length; j += 1) {
        pairScores.push(relatedness(evidence[i], evidence[j]));
        const semantic = semanticByPair.get(
          [evidence[i].id, evidence[j].id].sort().join('::'),
        );
        if (typeof semantic === 'number') semanticPairScores.push(semantic);
      }
    }

    const topic = signals.topics
      .map((candidate) => ({
        candidate,
        overlap: candidate.experienceIds.filter((id) =>
          discovery.evidenceExperienceIds.includes(id),
        ).length,
      }))
      .filter((item) => item.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap)[0]?.candidate;
    const timeSignal = topic
      ? signals.timeTopics.find((signal) => signal.topicId === topic.id)
      : undefined;

    const emotionLabels = [
      ...new Set(
        discovery.evidenceExperienceIds.flatMap(
          (id) => emotionById.get(id)?.labels ?? [],
        ),
      ),
    ].filter((label) => label !== 'はっきりした感情語なし');
    const averageValence = average(
      discovery.evidenceExperienceIds
        .map((id) => emotionById.get(id)?.valence)
        .filter((value): value is number => typeof value === 'number'),
    );
    const emotionText =
      emotionLabels.length > 0
        ? `${emotionLabels.slice(0, 3).join('・')}の手がかり（推定）`
        : averageValence === null
          ? undefined
          : 'はっきりした感情語は少なめ（推定）';

    const novelty = discovery.evidenceExperienceIds
      .map((id) => noveltyById.get(id))
      .filter((signal): signal is NoveltySignal => Boolean(signal))
      .sort((a, b) => b.noveltyScore - a.noveltyScore)[0];

    return {
      ...discovery,
      signals: {
        relatedness:
          semanticPairScores.length > 0
            ? Number((average(semanticPairScores) ?? 0).toFixed(2))
            : pairScores.length > 0
              ? Number((average(pairScores) ?? 0).toFixed(2))
              : undefined,
        relatednessSource:
          semanticPairScores.length > 0
            ? 'embedding'
            : pairScores.length > 0
              ? 'category-keyword'
              : undefined,
        emotion: emotionText,
        timeTrend: trendLabel(timeSignal),
        novelty: novelty
          ? `いつもと違う経験の候補を含みます（新しさ ${novelty.noveltyScore.toFixed(2)}）`
          : undefined,
        topicLabel: topic?.label,
        evidenceCount: discovery.evidenceExperienceIds.length,
      },
      uncertainty:
        discovery.uncertainty ??
        (discovery.evidenceExperienceIds.length < 3
          ? '根拠となる経験がまだ少ないため、偶然の共通点かもしれません。'
          : '記録された経験からの仮説です。記録されていない場面では違う可能性があります。'),
    };
  });
}
