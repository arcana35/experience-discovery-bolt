import type {
  Discovery,
  Experience,
  Idea,
  IdeaExpansion,
  IdeaPreferenceProfile,
} from '@/types/analysis';
import { experienceTitle } from '@/lib/experienceUtils';

/**
 * 目玉機能「x²+1」。
 *
 * 2026 = 45² + 1 にちなみ、アイデア x を
 *   x²: 深める・組み合わせる・大きくする
 *   +1: 明日できる次の一歩
 * の2段で広げる。
 *
 * 推論モデルは別に増やさない。Adaption接続時は、既存の
 * /api/analyze と同じモデルへ「拡大 → 次の一歩」の二段階prompt
 * （buildIdeaExpansionPrompt）を渡す想定で、demoでは同じ入力から
 * 決定的に生成する。根拠経験・方向・難しさ・好みを反映し、
 * 性格や能力は断定しない。
 */

function stableHash(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

function clean(value: string | undefined, fallback: string): string {
  const text = value?.trim();
  return text ? text : fallback;
}

const EXPANSION_BY_DIRECTION = {
  practical: {
    verb: '1週間のミニ実験にする',
    detail:
      '一度きりの試行で終わらせず、同じ形で数回試して記録を比べられる形に広げる。うまくいった条件と合わなかった条件を分けて残すと、次の判断材料になる。',
  },
  exploratory: {
    verb: '別分野と組み合わせる',
    detail:
      '元の案に、まだ触れていない分野や道具を1つだけ組み合わせる。全部を変えず、組み合わせた部分で何が変わるかを見られる形にする。',
  },
  unexpected: {
    verb: '制約を付けて逆転させる',
    detail:
      '時間・場所・道具のどれかに意図的な制約を付け、普段と逆の進め方を試す。意外な組み合わせが本当に効くか、小さく確かめられる形にする。',
  },
} as const;

export function buildIdeaExpansion(
  idea: Idea,
  sourceIdeaId: string,
  experiences: Experience[],
  discoveries: Discovery[],
  preferenceProfile: IdeaPreferenceProfile,
  now = new Date().toISOString(),
): IdeaExpansion {
  const related = (idea.relatedDiscoveryIds ?? [])
    .map((id) => discoveries.find((discovery) => discovery.id === id))
    .filter((discovery): discovery is Discovery => Boolean(discovery));
  const evidenceIds = [
    ...new Set([
      ...(idea.evidenceExperienceIds ?? []),
      ...related.flatMap((discovery) => discovery.evidenceExperienceIds),
    ]),
  ].filter((id) => experiences.some((experience) => experience.id === id));
  const evidence = evidenceIds
    .map((id) => experiences.find((experience) => experience.id === id))
    .filter((experience): experience is Experience => Boolean(experience));
  const labels = [...new Set(idea.featureLabels ?? [])].slice(0, 4);
  const direction = idea.direction ?? 'exploratory';
  const expansion = EXPANSION_BY_DIRECTION[direction];
  const wantsEasier =
    (preferenceProfile.reasonCounts['too-hard'] ?? 0) > 0 ||
    (preferenceProfile.reasonCounts['time-consuming'] ?? 0) > 0;
  const wantsFresh = (preferenceProfile.reasonCounts.fresh ?? 0) > 0;
  const avoidRepeat = (preferenceProfile.reasonCounts['already-done'] ?? 0) > 0;
  const minutes = wantsEasier ? 10 : 15;
  const evidenceText = evidence.length
    ? `根拠の経験「${evidence.slice(0, 3).map(experienceTitle).join('」「')}」を手がかりに、`
    : '根拠の経験を手がかりに、';
  const labelText = labels.length ? `特徴「${labels.join('・')}」を活かし、` : '';
  const freshText = wantsFresh ? '新鮮さを求める反応を受け、角度を1つ変えて、' : '';
  const repeatText = avoidRepeat ? '既にやったことの繰り返しではなく、' : '';

  return {
    id: `x2plus1-${stableHash(`${sourceIdeaId}|${idea.title}|${evidenceIds.join(',')}`)}`,
    sourceIdeaId,
    sourceIdeaTitle: idea.title,
    expandedTitle: `${idea.title}を${expansion.verb}`,
    expandedSummary: `${repeatText}${freshText}${evidenceText}${labelText}${clean(idea.summary, '元のアイデア')}を、${expansion.detail}`,
    expansionReason: `${clean(idea.reason, '発見から生まれた案')} そのうえで、元案を大きくするだけでなく、結果を比べたり次へつなげたりできる形にした。断定ではなく、試して確かめる仮説として扱う。`,
    nextStep: `明日、${minutes}分だけ「${clean(idea.firstStep, '最初の一歩を1つ試す')}」を行い、結果を1行だけ記録する。その記録を見て、続ける・変える・やめるのどれかを決める。`,
    evidenceExperienceIds: evidenceIds,
    direction,
    difficulty: wantsEasier
      ? idea.difficulty === '難しい'
        ? '普通'
        : '易しい'
      : idea.difficulty,
    featureLabels: labels,
    relatedDiscoveryIds: related
      .map((discovery) => discovery.id)
      .filter((id): id is string => Boolean(id)),
    createdAt: now,
    source: 'demo',
  };
}

/** 拡大版を既存の保存・フィードバック仕組みで扱えるIdea形へ変換する。 */
export function expansionAsIdea(expansion: IdeaExpansion): Idea {
  return {
    id: expansion.id,
    title: expansion.expandedTitle,
    summary: expansion.expandedSummary,
    reason: expansion.expansionReason,
    firstStep: expansion.nextStep,
    direction: expansion.direction,
    difficulty: expansion.difficulty,
    evidenceExperienceIds: expansion.evidenceExperienceIds,
    featureLabels: expansion.featureLabels,
    relatedDiscoveryIds: expansion.relatedDiscoveryIds,
  };
}

/**
 * Adaption接続時の二段階prompt。別モデルは増やさず、既存モデルへ
 * 「1. x²として拡大する → 2. +1として明日できる一歩を決める」と渡す。
 * 返答は IdeaExpansion と同じ項目のJSONだけにし、根拠IDは入力内だけを使う。
 */
export function buildIdeaExpansionPrompt(
  idea: Idea,
  experiences: Experience[],
  preferenceProfile: IdeaPreferenceProfile,
): string {
  return [
    '次のアイデアを「x²+1」で広げてください。',
    '第1段階 x²: 元のアイデアを深める・組み合わせる・大きくする。',
    '第2段階 +1: 明日できる具体行動を1つだけ決める。',
    '入力にない事実を作らず、性格・能力を断定しないでください。根拠IDは入力の経験IDだけを使ってください。',
    '出力は {"expandedTitle":string,"expandedSummary":string,"expansionReason":string,"nextStep":string,"evidenceExperienceIds":string[]} のJSONだけにしてください。',
    `好み: ${preferenceProfile.summary}`,
    `アイデア: ${JSON.stringify(idea)}`,
    `経験: ${JSON.stringify(experiences.map((experience) => ({ id: experience.id, title: experienceTitle(experience), body: experience.body })))}`,
  ].join('\n');
}
