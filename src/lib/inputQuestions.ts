import type {
  Discovery,
  DiscoveryFeedback,
  Experience,
  IdeaFeedback,
  YesNoAnswer,
} from '@/types/analysis';
import {
  CATEGORY_OPTIONS,
  experienceCategories,
  experienceText,
  experienceTitle,
} from '@/lib/experienceUtils';

/**
 * 入力方式（選択式質問 / Yes-No質問）の質問生成。
 *
 * 固定質問を順番に出すのではなく、既存経験・カテゴリ・最近の発見・
 * アイデアへの反応・Yes/No回答履歴から「今不足している情報」を推定し、
 * 補える質問を前に出す。性格・能力の判定ではなく、次回分析の材料集め。
 * Yes/Noは「Yesなら経験として保存、No/分からないは断定しない」。
 */

export interface ChoiceQuestion {
  id: string;
  label: string;
  /** なぜこの質問か（短い理由表示） */
  context: string;
  options: string[];
  categories: string[];
  /** 高いほど先に出す。表示には使わない。 */
  priority?: number;
}

export interface YesNoPrompt {
  id: string;
  /** 質問文 */
  label: string;
  /** なぜこの質問か（短い理由表示） */
  reason?: string;
  /** 回答履歴で似た質問を後ろへ回すための話題 */
  topic?: string;
  /** Yesの時に経験として保存する文 */
  experienceTitle: string;
  experienceBody: string;
  categories: string[];
  priority?: number;
}

export interface QuestionContext {
  discoveries?: Discovery[];
  discoveryFeedback?: Record<string, DiscoveryFeedback>;
  ideaFeedback?: Record<string, IdeaFeedback>;
  /** promptId -> 回答。保存済み状態の形でも受け付ける。 */
  yesNoAnswers?: Record<string, YesNoAnswer | { answer: YesNoAnswer }>;
  yesNoSignals?: YesNoSignal[];
}

function sortedByRecent(experiences: Experience[]): Experience[] {
  return [...experiences].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function recentCategory(experiences: Experience[]): string | undefined {
  const counts = new Map<string, number>();
  sortedByRecent(experiences)
    .slice(0, 8)
    .forEach((experience) => {
      experienceCategories(experience).forEach((category) => {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      });
    });
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function categoryCounts(experiences: Experience[]): Map<string, number> {
  const counts = new Map<string, number>();
  experiences.forEach((experience) => {
    experienceCategories(experience).forEach((category) => {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    });
  });
  return counts;
}

/** 記録が少ないカテゴリ。経験が少ないうちは「不足」と決めつけないよう呼び出し側で重みを下げる。 */
function missingCategories(experiences: Experience[]): string[] {
  const counts = categoryCounts(experiences);
  return CATEGORY_OPTIONS.filter((category) => category !== 'その他')
    .map((category) => ({ category, count: counts.get(category) ?? 0 }))
    .sort((a, b) => a.count - b.count)
    .filter((item) => item.count === 0)
    .map((item) => item.category);
}

function timeOfDayLabel(now: Date): string {
  const hour = now.getHours();
  if (hour < 5) return '深夜';
  if (hour < 11) return '午前';
  if (hour < 17) return '午後';
  if (hour < 22) return '夜';
  return '深夜';
}

function shortTitle(title: string, max = 28): string {
  const clean = title.trim().replace(/\s+/g, ' ');
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function answeredChoicePromptIds(experiences: Experience[]): Set<string> {
  const ids = new Set<string>();
  experiences.forEach((experience) => {
    const promptId = experience.answers?.promptId;
    if (promptId && experience.answers?.inputMode === 'choice') ids.add(promptId);
  });
  return ids;
}

function discoveryFeedbackOf(
  discovery: Discovery,
  index: number,
  context: QuestionContext,
): DiscoveryFeedback | undefined {
  return (
    context.discoveryFeedback?.[discovery.id ?? `discovery-${index}`] ??
    context.discoveryFeedback?.[`discovery-${index}`]
  );
}

function latestIdeaFeedback(context: QuestionContext): IdeaFeedback[] {
  return Object.values(context.ideaFeedback ?? {}).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

function textCoverage(experiences: Experience[], words: string[]): number {
  if (experiences.length === 0) return 0;
  const hits = experiences.filter((experience) =>
    words.some((word) => experienceText(experience).includes(word)),
  ).length;
  return hits / experiences.length;
}

function hasRatings(experiences: Experience[]): boolean {
  return experiences.some((experience) =>
    Object.values(experience.ratings ?? {}).some(
      (value) => typeof value === 'number',
    ),
  );
}

export function buildChoiceQuestions(
  experiences: Experience[],
  now = new Date(),
  context: QuestionContext = {},
): ChoiceQuestion[] {
  const category = recentCategory(experiences);
  const latest = sortedByRecent(experiences)[0];
  const timeLabel = timeOfDayLabel(now);
  const answered = answeredChoicePromptIds(experiences);
  const questions: ChoiceQuestion[] = [];

  const push = (question: ChoiceQuestion) => {
    // 個別化した質問は一度答えたら繰り返さない。一般質問は日々の記録として残す。
    if (answered.has(question.id) && (question.priority ?? 0) >= 65) return;
    if (questions.some((item) => item.id === question.id)) return;
    questions.push(question);
  };

  // 1. 発見の確かめ直し：低確信・反対根拠・「違う」反応は、補足が一番効く。
  (context.discoveries ?? []).slice(0, 6).forEach((discovery, index) => {
    const feedback = discoveryFeedbackOf(discovery, index, context);
    const title = shortTitle(discovery.title);
    const key = discovery.id ?? `discovery-${index}`;
    if (feedback === 'does-not-fit') {
      push({
        id: `discovery-closer-${key}`,
        label: `「${title}」と違うなら、近いのはどれですか？`,
        context: '違うと答えた発見を、次回ずらさないためです。',
        options: ['場面による', '逆に近い', 'まだ分からない', '当てはまらない'],
        categories: [],
        priority: 98,
      });
    } else if (feedback === 'fits') {
      // 「当てはまる」と答えた発見は、不確実性の文言が付いていても深掘り側へ回す。
      // （uncertaintyはほぼ全発見に付くため、後ろに置くとこの分岐へ届かない）
      push({
        id: `discovery-deepen-${key}`,
        label: `「${title}」を感じたのは、どんな時ですか？`,
        context: '合っていると答えた発見を、具体例で補うためです。',
        options: ['作っている時', '学んでいる時', '人と関わる時', '一人で考える時', 'まだ分からない'],
        categories: [],
        priority: 82,
      });
    } else if (
      discovery.confidence === '低' ||
      (discovery.counterEvidenceExperienceIds?.length ?? 0) > 0 ||
      Boolean(discovery.uncertainty)
    ) {
      push({
        id: `discovery-check-${key}`,
        label: `「${title}」に近い場面は、最近ありましたか？`,
        context: 'この発見はまだ材料が少ないためです。',
        options: ['あった', '少しあった', 'なかった', 'まだ分からない'],
        categories: [],
        priority: 100,
      });
    }
  });

  // 2. アイデアへの反応から、次に合う形を聞く。
  const ideaFeedback = latestIdeaFeedback(context);
  const hardFeedback = ideaFeedback.find(
    (item) =>
      item.verdict !== 'want' &&
      item.reasons.some((reason) => reason === 'too-hard' || reason === 'time-consuming'),
  );
  if (hardFeedback) {
    push({
      id: 'idea-step-size',
      label: '試しやすい一歩は、どのくらいですか？',
      context: '難しさ・時間への反応を受けて聞いています。',
      options: ['5分だけ', '15分くらい', '休日にまとめて', '誰かと一緒なら', '今は休みたい'],
      categories: ['挑戦'],
      priority: 92,
    });
  }
  const doneFeedback = ideaFeedback.find((item) => item.reasons.includes('already-done'));
  if (doneFeedback) {
    push({
      id: 'idea-not-repeat',
      label: '次は、どんな角度なら新しく感じますか？',
      context: '既にやった案の繰り返しを避けるためです。',
      options: ['相手を変える', '場所を変える', '道具を変える', '小さく作り直す', 'まだ分からない'],
      categories: ['挑戦'],
      priority: 88,
    });
  }
  const freshFeedback = ideaFeedback.find(
    (item) => item.verdict === 'want' && item.reasons.includes('fresh'),
  );
  if (freshFeedback) {
    push({
      id: 'idea-fresh-angle',
      label: '新鮮に感じたのは、どの部分ですか？',
      context: '新鮮と答えた反応の理由を補うためです。',
      options: ['組み合わせ', '初めての分野', 'やり方', '相手や場所', 'まだ分からない'],
      categories: [],
      priority: 86,
    });
  }
  const wantFeedback = ideaFeedback.find((item) => item.verdict === 'want');
  if (wantFeedback) {
    push({
      id: 'idea-appeal',
      label: `「${shortTitle(wantFeedback.ideaTitle)}」の、惹かれた点は？`,
      context: 'やってみたいと答えた理由を残すためです。',
      options: ['すぐできそう', '好きなことに近い', '新しくて面白そう', '誰かの役に立ちそう', 'まだ分からない'],
      categories: [],
      priority: 84,
    });
  }

  // 3. 不足カテゴリ・不足している文脈（誰と／どこで／気持ち）を補う。
  const missing = missingCategories(experiences);
  if (missing[0] && experiences.length >= 3) {
    push({
      id: `missing-category-${missing[0]}`,
      label: `最近「${missing[0]}」に近い出来事はありましたか？`,
      context: `「${missing[0]}」の記録がまだ少ないためです。`,
      options: ['あった', '少しあった', 'なかった', '思い出せない'],
      categories: [missing[0]],
      priority: 78,
    });
  }
  if (experiences.length >= 3 && textCoverage(experiences, ['友', '家族', '先生', '後輩', '先輩', '誰か', '一緒', '話し']) < 0.2) {
    push({
      id: 'context-people',
      label: '最近の出来事は、誰かと一緒でしたか？',
      context: '誰との経験かが、記録に少なめです。',
      options: ['一人だった', '友達と', '家族と', '部活・学校の人と', 'まだ分からない'],
      categories: ['人間関係'],
      priority: 74,
    });
  }
  if (experiences.length >= 3 && !hasRatings(experiences)) {
    push({
      id: 'context-feeling',
      label: '最近の経験のあと、気持ちに近いのは？',
      context: '気持ちの記録が少ないためです。',
      options: ['楽しかった', 'ほっとした', '悔しかった', '疲れた', 'まだ分からない'],
      categories: [],
      priority: 76,
    });
  }
  if (experiences.length >= 3 && textCoverage(experiences, ['家', '学校', '部活', '外', '店', '公園', '電車', 'バス']) < 0.2) {
    push({
      id: 'context-place',
      label: '最近印象に残った場所は、どこに近いですか？',
      context: '場所の手がかりが記録に少なめです。',
      options: ['家', '学校・部活', '外を歩いた場所', '店や施設', 'まだ分からない'],
      categories: [],
      priority: 70,
    });
  }

  // 4. 従来の状況別質問（優先度は低め）。
  if (latest) {
    push({
      id: 'since-latest',
      label: `「${shortTitle(experienceTitle(latest))}」のあと、気持ちに一番近いのはどれですか？`,
      context: '直近の経験の続きを聞く質問です。',
      options: [
        'もっとやりたくなった',
        'ほっとした',
        '悔しさが残った',
        '考え方が少し変わった',
        'まだ整理できていない',
      ],
      categories: experienceCategories(latest),
      priority: 64,
    });
  } else {
    push({
      id: 'first-step',
      label: '2026年に入ってから、心に残っているのはどんな場面ですか？',
      context: '最初の記録のための質問です。',
      options: [
        '何かに挑戦した場面',
        '誰かと協力した場面',
        '新しい場所や物に出会った場面',
        '失敗して考えた場面',
        '好きなことに没頭した場面',
      ],
      categories: [],
      priority: 90,
    });
  }

  if (category) {
    push({
      id: 'recent-category',
      label: `最近「${category}」の経験が多めです。今日はその中で何がありましたか？`,
      context: '最近の記録のカテゴリから作った質問です。',
      options: [
        '前より少し進んだ',
        '新しいやり方を試した',
        '誰かと一緒にやった',
        '一人で深めた',
        '壁に当たった',
        '今日は触れなかった',
      ],
      categories: [category],
      priority: 60,
    });
  }

  push({
    id: 'energy-source',
    label: '最近、エネルギーが湧いたのはどんな時ですか？',
    context: '好みや動機の手がかりになる質問です。',
    options: [
      '作っている時',
      '学んで分かった時',
      '人と話している時',
      '体を動かしている時',
      '一人で考えている時',
      'まだ分からない',
    ],
    categories: [],
    priority: 58,
  });

  push({
    id: 'today-highlight',
    label: `今日の${timeLabel}までに、一番印象に残っているのはどれですか？`,
    context: '時間帯に合わせた質問です。選ぶだけで経験として記録できます。',
    options: [
      '何かを作った・進めた',
      '人と話して気づきがあった',
      '新しいことを知った',
      'うまくいかず考えた',
      '休んで回復した',
      '特に何もなかった',
    ],
    categories: category ? [category] : [],
    priority: 50,
  });

  return questions
    .map((question, index) => ({ question, index }))
    .sort(
      (a, b) =>
        (b.question.priority ?? 0) - (a.question.priority ?? 0) || a.index - b.index,
    )
    .map((item) => item.question);
}

export const YES_NO_PROMPTS: YesNoPrompt[] = [
  {
    id: 'made-something',
    label: '最近、何かを作りましたか？',
    reason: '作る経験の有無を補います。',
    topic: 'making',
    experienceTitle: '何かを作った',
    experienceBody: '最近、何かを作った経験がある。作ること自体が記録として残る出来事だった。',
    categories: ['趣味', '挑戦'],
    priority: 50,
  },
  {
    id: 'likes-making',
    label: 'ものを作るのは好きですか？',
    reason: '好みの手がかりになります。',
    topic: 'making',
    experienceTitle: '作ることが好き',
    experienceBody: 'ものを作ることが好きだと感じている。',
    categories: ['趣味'],
    priority: 48,
  },
  {
    id: 'helped-someone',
    label: '最近、誰かの役に立てたと感じましたか？',
    reason: '人との関わりを補います。',
    topic: 'people',
    experienceTitle: '誰かの役に立てた',
    experienceBody: '最近、誰かの役に立てたと感じた経験がある。',
    categories: ['人間関係'],
    priority: 50,
  },
  {
    id: 'new-place',
    label: '最近、初めての場所へ行きましたか？',
    reason: '新しい場面の記録を補います。',
    topic: 'place',
    experienceTitle: '初めての場所へ行った',
    experienceBody: '最近、初めての場所へ行った経験がある。',
    categories: ['旅', 'イベント'],
    priority: 48,
  },
  {
    id: 'learned-new',
    label: '最近、新しいことを学んで面白いと思いましたか？',
    reason: '学びの手がかりを補います。',
    topic: 'learning',
    experienceTitle: '新しいことを学んで面白かった',
    experienceBody: '最近、新しいことを学んで面白いと感じた経験がある。',
    categories: ['学び'],
    priority: 50,
  },
  {
    id: 'likes-talking',
    label: '人と話して考えるのは好きですか？',
    reason: '考え方の好みを補います。',
    topic: 'people',
    experienceTitle: '人と話して考えるのが好き',
    experienceBody: '人と話して考えることが好きだと感じている。',
    categories: ['人間関係'],
    priority: 48,
  },
  {
    id: 'overcame',
    label: '最近、難しいことを乗り越えましたか？',
    reason: '挑戦の記録を補います。',
    topic: 'challenge',
    experienceTitle: '難しいことを乗り越えた',
    experienceBody: '最近、難しいことを乗り越えた経験がある。',
    categories: ['挑戦'],
    priority: 50,
  },
  {
    id: 'want-more',
    label: '今、もっと時間をかけたいことがありますか？',
    reason: '今の関心を補います。',
    topic: 'interest',
    experienceTitle: 'もっと時間をかけたいことがある',
    experienceBody: '今、もっと時間をかけたいことがあると感じている。',
    categories: ['挑戦'],
    priority: 52,
  },
];

const YES_FOLLOW_UPS: Record<string, YesNoPrompt> = {
  'likes-making': {
    id: 'followup-making-share',
    label: '作ったものを、誰かに見せたことはありますか？',
    reason: '作ることが好き、の続きです。',
    topic: 'making',
    experienceTitle: '作ったものを見せた',
    experienceBody: '作ったものを誰かに見せた経験がある。',
    categories: ['趣味', '人間関係'],
    priority: 84,
  },
  'likes-talking': {
    id: 'followup-talking-change',
    label: '話していて、考えが変わったことはありますか？',
    reason: '話して考えるのが好き、の続きです。',
    topic: 'people',
    experienceTitle: '話して考えが変わった',
    experienceBody: '人と話していて、考えが変わった経験がある。',
    categories: ['人間関係', '学び'],
    priority: 84,
  },
  'learned-new': {
    id: 'followup-learning-use',
    label: '学んだことを、実際に使ってみましたか？',
    reason: '学んで面白かった、の続きです。',
    topic: 'learning',
    experienceTitle: '学んだことを使ってみた',
    experienceBody: '新しく学んだことを実際に使ってみた経験がある。',
    categories: ['学び', '挑戦'],
    priority: 84,
  },
  'want-more': {
    id: 'followup-want-small',
    label: 'そのことに、今週少しだけ触れられそうですか？',
    reason: '時間をかけたいことの続きです。',
    topic: 'interest',
    experienceTitle: '今週少し触れられそう',
    experienceBody: 'もっと時間をかけたいことに、今週少しだけ触れられそうだと感じている。',
    categories: ['挑戦'],
    priority: 82,
  },
};

function yesNoAnswerOf(
  promptId: string,
  context: QuestionContext,
): YesNoAnswer | undefined {
  const value = context.yesNoAnswers?.[promptId];
  if (value) return typeof value === 'string' ? value : value.answer;
  return context.yesNoSignals?.find((signal) => signal.promptId === promptId)?.answer;
}

/**
 * 個別化したYes/No質問を、不足情報が補える順に並べる。
 * 回答済みは返さない。No/分からないの話題は似た質問を後ろへ回す。
 */
export function buildYesNoPrompts(
  experiences: Experience[],
  context: QuestionContext = {},
): YesNoPrompt[] {
  const prompts: YesNoPrompt[] = [];
  const push = (prompt: YesNoPrompt) => {
    if (yesNoAnswerOf(prompt.id, context)) return;
    if (prompts.some((item) => item.id === prompt.id)) return;
    prompts.push(prompt);
  };

  // 発見の確かめ直し
  (context.discoveries ?? []).slice(0, 6).forEach((discovery, index) => {
    const feedback = discoveryFeedbackOf(discovery, index, context);
    if (feedback === 'does-not-fit') return;
    if (
      discovery.confidence === '低' ||
      (discovery.counterEvidenceExperienceIds?.length ?? 0) > 0 ||
      Boolean(discovery.uncertainty)
    ) {
      const key = discovery.id ?? `discovery-${index}`;
      push({
        id: `yesno-discovery-${key}`,
        label: `「${shortTitle(discovery.title)}」に近い場面はありましたか？`,
        reason: 'この発見はまだ材料が少ないためです。',
        topic: 'discovery',
        experienceTitle: `「${shortTitle(discovery.title)}」に近い場面があった`,
        experienceBody: `発見「${discovery.title}」に近い場面があったと感じている。`,
        categories: [],
        priority: 100,
      });
    }
  });

  // アイデア反応から
  const ideaFeedback = latestIdeaFeedback(context);
  if (
    ideaFeedback.some(
      (item) =>
        item.verdict !== 'want' &&
        item.reasons.some((reason) => reason === 'too-hard' || reason === 'time-consuming'),
    )
  ) {
    push({
      id: 'yesno-small-step',
      label: '小さく分ければ、試しやすくなりますか？',
      reason: '難しさ・時間への反応を受けています。',
      topic: 'step-size',
      experienceTitle: '小さく分ければ試しやすい',
      experienceBody: '小さく分ければ試しやすくなると感じている。',
      categories: ['挑戦'],
      priority: 92,
    });
  }
  if (ideaFeedback.some((item) => item.verdict === 'want' && item.reasons.includes('fresh'))) {
    push({
      id: 'yesno-fresh-combination',
      label: 'いつもと違う組み合わせも、試してみたいですか？',
      reason: '新鮮と答えた反応の続きです。',
      topic: 'fresh',
      experienceTitle: '違う組み合わせも試したい',
      experienceBody: 'いつもと違う組み合わせも試してみたいと感じている。',
      categories: ['挑戦'],
      priority: 88,
    });
  }

  // Yes回答の続き
  Object.entries(YES_FOLLOW_UPS).forEach(([sourceId, prompt]) => {
    if (yesNoAnswerOf(sourceId, context) === 'yes') push(prompt);
  });

  // 不足カテゴリ
  const missing = missingCategories(experiences);
  if (missing[0] && experiences.length >= 3) {
    push({
      id: `yesno-missing-${missing[0]}`,
      label: `最近「${missing[0]}」に近い出来事はありましたか？`,
      reason: `「${missing[0]}」の記録がまだ少ないためです。`,
      topic: `category-${missing[0]}`,
      experienceTitle: `「${missing[0]}」に近い出来事があった`,
      experienceBody: `最近「${missing[0]}」に近い出来事があった。`,
      categories: [missing[0]],
      priority: 80,
    });
  }
  if (
    experiences.length >= 3 &&
    textCoverage(experiences, ['友', '家族', '先生', '後輩', '先輩', '誰か', '一緒', '話し']) < 0.2
  ) {
    push({
      id: 'yesno-with-someone',
      label: '最近、誰かと一緒に何かしましたか？',
      reason: '誰との経験かが、記録に少なめです。',
      topic: 'people',
      experienceTitle: '誰かと一緒に何かした',
      experienceBody: '最近、誰かと一緒に何かした経験がある。',
      categories: ['人間関係'],
      priority: 76,
    });
  }

  YES_NO_PROMPTS.forEach(push);

  // No/分からないと答えた話題は、似た質問を後ろへ回す（消しはしない）。
  const cooledTopics = new Set<string>();
  YES_NO_PROMPTS.forEach((prompt) => {
    const answer = yesNoAnswerOf(prompt.id, context);
    if (answer && answer !== 'yes' && prompt.topic) cooledTopics.add(prompt.topic);
  });

  return prompts
    .map((prompt, index) => ({
      prompt,
      index,
      score:
        (prompt.priority ?? 0) -
        (prompt.topic && cooledTopics.has(prompt.topic) ? 35 : 0),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.prompt);
}

export interface YesNoSignal {
  promptId: string;
  answer: Exclude<YesNoAnswer, 'yes'>;
  answeredAt: string;
}
