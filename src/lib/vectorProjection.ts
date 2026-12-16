import type { ExperienceEmbedding, SemanticPoint, TopicCluster } from '@/types/analysis';

/**
 * 経験ベクトルをPCAで2次元へ射影する軽量実装。
 * 軸自体に固定した意味はなく、「近い点ほど意味が近い」配置として読む。
 * べき乗法で第1・第2主成分を求めるため、外部ライブラリは不要。
 */

function normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
  return norm === 0 ? vector.map(() => 0) : vector.map((v) => v / norm);
}

function dot(a: number[], b: number[]): number {
  return a.reduce((sum, v, i) => sum + v * (b[i] ?? 0), 0);
}

/** 中心化済み行列の主成分方向をべき乗法で求める */
function principalComponent(rows: number[][], seed: number[]): number[] {
  let component = normalize(seed);
  if (component.every((v) => v === 0)) return component;
  for (let iteration = 0; iteration < 60; iteration += 1) {
    const scores = rows.map((row) => dot(row, component));
    const next = Array.from({ length: component.length }, (_, dim) =>
      rows.reduce((sum, row, i) => sum + row[dim] * scores[i], 0),
    );
    const normalized = normalize(next);
    const change = Math.abs(dot(normalized, component));
    component = normalized;
    if (change > 0.999999) break;
  }
  // 符号を安定させる（最大成分を正に）
  const maxIndex = component.reduce(
    (best, v, i) => (Math.abs(v) > Math.abs(component[best]) ? i : best),
    0,
  );
  return component[maxIndex] < 0 ? component.map((v) => -v) : component;
}

export function projectEmbeddings(
  embeddings: ExperienceEmbedding[],
  topics: TopicCluster[] = [],
): SemanticPoint[] {
  if (embeddings.length === 0) return [];
  const topicByExperience = new Map<string, string>();
  topics.forEach((topic) =>
    topic.experienceIds.forEach((id) => topicByExperience.set(id, topic.id)),
  );

  if (embeddings.length === 1) {
    return [{
      experienceId: embeddings[0].experienceId,
      x: 0,
      y: 0,
      topicId: topicByExperience.get(embeddings[0].experienceId),
    }];
  }

  const dimensions = Math.min(...embeddings.map((e) => e.vector.length));
  const vectors = embeddings.map((e) => normalize(e.vector.slice(0, dimensions)));
  const mean = Array.from({ length: dimensions }, (_, dim) =>
    vectors.reduce((sum, v) => sum + v[dim], 0) / vectors.length,
  );
  const centered = vectors.map((v) => v.map((value, dim) => value - mean[dim]));

  // 初期値は分散の大きい次元から決定的に作る
  const variance = Array.from({ length: dimensions }, (_, dim) =>
    centered.reduce((sum, row) => sum + row[dim] * row[dim], 0),
  );
  const seedOrder = variance
    .map((value, dim) => ({ value, dim }))
    .sort((a, b) => b.value - a.value);
  const seed1 = Array.from({ length: dimensions }, () => 0);
  seedOrder.slice(0, 8).forEach(({ dim }, rank) => { seed1[dim] = 1 / (rank + 1); });
  const pc1 = principalComponent(centered, seed1);

  // 第1主成分を取り除いて第2主成分を求める
  const deflated = centered.map((row) => {
    const score = dot(row, pc1);
    return row.map((value, dim) => value - score * pc1[dim]);
  });
  const seed2 = Array.from({ length: dimensions }, () => 0);
  seedOrder.slice(0, 8).forEach(({ dim }, rank) => { seed2[dim] = (rank % 2 === 0 ? 1 : -1) / (rank + 1); });
  const pc2raw = principalComponent(deflated, seed2);
  const overlap = dot(pc2raw, pc1);
  const pc2 = normalize(pc2raw.map((value, dim) => value - overlap * pc1[dim]));

  const raw = centered.map((row, i) => ({
    experienceId: embeddings[i].experienceId,
    x: dot(row, pc1),
    y: dot(row, pc2),
    topicId: topicByExperience.get(embeddings[i].experienceId),
  }));

  // 表示用に -1..1 へ正規化（縦横で同じ倍率を使い、距離感を歪めない）
  const maxAbs = Math.max(0.0001, ...raw.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)]));
  return raw.map((point) => ({
    ...point,
    x: Number((point.x / maxAbs).toFixed(4)),
    y: Number((point.y / maxAbs).toFixed(4)),
  }));
}
