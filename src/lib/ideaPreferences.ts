import type {
  Idea,
  IdeaDirection,
  IdeaFeedback,
  IdeaFeedbackReason,
  IdeaPreferenceProfile,
} from '@/types/analysis';

/**
 * アイデアへのフィードバックから「最近の好み」を作り、
 * 次のアイデア生成・並び順へ反映するための純粋ロジック。
 * 性格判定ではなく、直近の反応の集計として扱う。
 */

export const IDEA_FEEDBACK_REASON_LABEL: Record<IdeaFeedbackReason, string> = {
  'fits-me': '今の自分に合う',
  'too-hard': '難しすぎる',
  'time-consuming': '時間がかかる',
  fresh: '新鮮',
  'already-done': '既にやった',
  'not-now': '今ではない',
};

export const IDEA_DIRECTION_LABEL: Record<IdeaDirection, string> = {
  practical: 'すぐ試せる',
  exploratory: '新しい分野を試す',
  unexpected: '意外な組み合わせ',
};

const VERDICT_WEIGHT = { want: 2, 'slightly-off': -0.5, 'not-interested': -2 } as const;

export function buildIdeaPreferenceProfile(
  feedback: Record<string, IdeaFeedback>,
): IdeaPreferenceProfile {
  const entries = Object.values(feedback).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const directionScores = new Map<IdeaDirection, number>();
  const labelScores = new Map<string, number>();
  const difficultyScores = new Map<NonNullable<Idea['difficulty']>, number>();
  const reasonCounts: Partial<Record<IdeaFeedbackReason, number>> = {};

  entries.forEach((item, index) => {
    // 新しいフィードバックほど少し重く見る
    const recency = Math.max(0.5, 1 - index * 0.08);
    const weight = VERDICT_WEIGHT[item.verdict] * recency;
    if (item.direction) {
      directionScores.set(item.direction, (directionScores.get(item.direction) ?? 0) + weight);
    }
    item.featureLabels.forEach((label) => {
      labelScores.set(label, (labelScores.get(label) ?? 0) + weight);
    });
    if (item.difficulty) {
      difficultyScores.set(
        item.difficulty,
        (difficultyScores.get(item.difficulty) ?? 0) + weight,
      );
    }
    item.reasons.forEach((reason) => {
      // 理由は反応とセットで読む。「新鮮」でも興味なしなら歓迎とは限らない。
      const positiveReason = reason === 'fresh' || reason === 'fits-me';
      if ((positiveReason && item.verdict === 'want') || (!positiveReason && item.verdict !== 'want')) {
        reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1;
      }
    });
  });

  const directionList = [...directionScores.entries()]
    .map(([direction, score]) => ({ direction, score: Number(score.toFixed(2)) }))
    .sort((a, b) => b.score - a.score);
  const likedDirections = directionList.filter((item) => item.score > 0);
  const avoidedDirections = directionList.filter((item) => item.score < 0).reverse();
  const likedLabels = [...labelScores.entries()]
    .filter(([, score]) => score > 0)
    .map(([label, score]) => ({ label, score: Number(score.toFixed(2)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const avoidedLabels = [...labelScores.entries()]
    .filter(([, score]) => score < 0)
    .map(([label, score]) => ({ label, score: Number(score.toFixed(2)) }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);
  const preferredDifficulty = [...difficultyScores.entries()]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])[0]?.[0];

  const summaryParts: string[] = [];
  if (likedDirections[0] && likedDirections[0].score > 0) {
    summaryParts.push(`「${IDEA_DIRECTION_LABEL[likedDirections[0].direction]}」方向に反応がよい`);
  }
  if (likedLabels.length > 0) {
    summaryParts.push(`好みの手がかり：${likedLabels.map((l) => l.label).join('、')}`);
  }
  if (reasonCounts['too-hard'] || reasonCounts['time-consuming']) {
    summaryParts.push('難しさ・時間のかかりすぎを避けたい');
  }
  if (reasonCounts.fresh) summaryParts.push('新鮮さを歓迎している');
  if (reasonCounts['already-done']) summaryParts.push('既にやったものの繰り返しは避けたい');

  return {
    feedbackCount: entries.length,
    likedDirections,
    avoidedDirections,
    likedLabels,
    avoidedLabels,
    preferredDifficulty,
    reasonCounts,
    summary: summaryParts.length
      ? summaryParts.join('。') + '。'
      : 'まだ好みの材料が少ないため、幅広く提案します。',
  };
}

/** 1つのアイデアが現在の好みにどれだけ合うか（並び替え用） */
export function ideaPreferenceScore(
  idea: Idea,
  profile: IdeaPreferenceProfile,
): number {
  if (profile.feedbackCount === 0) return 0;
  let score = 0;
  if (idea.direction) {
    score += profile.likedDirections.find((d) => d.direction === idea.direction)?.score ?? 0;
    // 避けたい方向は負のscoreを持つため、そのまま減点として反映する。
    score +=
      (profile.avoidedDirections ?? []).find((d) => d.direction === idea.direction)
        ?.score ?? 0;
  }
  (idea.featureLabels ?? []).forEach((label) => {
    score += profile.likedLabels.find((l) => l.label === label)?.score ?? 0;
    score += profile.avoidedLabels.find((l) => l.label === label)?.score ?? 0;
  });
  if (profile.preferredDifficulty && idea.difficulty === profile.preferredDifficulty) {
    score += 0.6;
  }
  if (
    (profile.reasonCounts['too-hard'] ?? 0) > 0 &&
    idea.difficulty === '難しい'
  ) {
    score -= 1.2;
  }
  if (
    (profile.reasonCounts.fresh ?? 0) > 0 &&
    idea.direction === 'unexpected'
  ) {
    score += 0.8;
  }
  return Number(score.toFixed(2));
}

/**
 * 好みを反映してアイデアを並べ替え、理由と最初の一歩を調整する。
 * フィードバック前後で違いが見えるよう preferenceNote を付ける。
 */
export function applyPreferencesToIdeas(
  ideas: Idea[],
  profile: IdeaPreferenceProfile,
  options: { rewrite?: boolean } = {},
): Idea[] {
  const rewrite = options.rewrite ?? true;
  if (profile.feedbackCount === 0) return ideas;
  const wantsEasier =
    (profile.reasonCounts['too-hard'] ?? 0) > 0 ||
    (profile.reasonCounts['time-consuming'] ?? 0) > 0;
  const wantsFresh = (profile.reasonCounts.fresh ?? 0) > 0;
  const avoidRepeat = (profile.reasonCounts['already-done'] ?? 0) > 0;

  return ideas
    .map((idea, index) => {
      const score = ideaPreferenceScore(idea, profile);
      const notes: string[] = [];
      let firstStep = idea.firstStep;
      let difficulty = idea.difficulty;
      let summary = idea.summary;

      if (rewrite && wantsEasier && (idea.difficulty === '難しい' || idea.difficulty === '普通')) {
        difficulty = idea.difficulty === '難しい' ? '普通' : '易しい';
        firstStep = `まずは15分だけ小さく試す：${idea.firstStep}`;
        notes.push('「難しすぎる／時間がかかる」という反応を受け、最初の一歩を小さくしました');
      }
      if (wantsFresh && idea.direction === 'unexpected') {
        notes.push('「新鮮」という反応を受け、意外な組み合わせを前に出しました');
      }
      if (rewrite && avoidRepeat) {
        summary = `${idea.summary}（既にやったことの繰り返しではなく、角度を変えた案として提案しています）`;
        notes.push('「既にやった」という反応を受け、繰り返しを避ける角度にしました');
      }
      if (score >= 1.5) {
        notes.push('最近「やってみたい」と反応した方向・特徴に近い案です');
      } else if (score <= -1.5) {
        notes.push('最近の反応では合いにくかった方向のため、後ろに置いています');
      }

      return {
        idea: {
          ...idea,
          summary,
          firstStep,
          difficulty,
          preferenceNote: notes.length ? notes.join('。') + '。' : undefined,
        },
        score,
        index,
      };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.idea);
}

/** Adaptionへ渡す好み要約（性格断定に使わない指示付き） */
export function preferenceSummaryForApi(
  profile: IdeaPreferenceProfile,
): Record<string, unknown> | undefined {
  if (profile.feedbackCount === 0) return undefined;
  return {
    feedbackCount: profile.feedbackCount,
    summary: profile.summary,
    likedDirections: profile.likedDirections,
    avoidedDirections: profile.avoidedDirections ?? [],
    likedLabels: profile.likedLabels,
    avoidedLabels: profile.avoidedLabels,
    preferredDifficulty: profile.preferredDifficulty,
    reasonCounts: profile.reasonCounts,
    note: 'これは直近のアイデアへの反応の集計であり、性格・能力の判定ではありません。アイデアの方向・難易度・最初の一歩の調整にだけ使ってください。',
  };
}
