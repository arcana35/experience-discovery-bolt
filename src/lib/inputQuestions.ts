import type { Experience, YesNoAnswer } from '@/types/analysis';
import { experienceCategories, experienceTitle } from '@/lib/experienceUtils';

/**
 * 入力方式（選択式質問 / Yes-No質問）の質問生成。
 * 最近の経験・カテゴリ・時間帯に合わせて質問を変える。
 * Yes/Noは「Yesなら経験として保存、No/分からないは断定しない」。
 */

export interface ChoiceQuestion {
  id: string;
  label: string;
  context: string;
  options: string[];
  categories: string[];
}

export interface YesNoPrompt {
  id: string;
  /** 質問文 */
  label: string;
  /** Yesの時に経験として保存する文 */
  experienceTitle: string;
  experienceBody: string;
  categories: string[];
}

function recentCategory(experiences: Experience[]): string | undefined {
  const counts = new Map<string, number>();
  [...experiences]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)
    .forEach((experience) => {
      experienceCategories(experience).forEach((category) => {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      });
    });
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function timeOfDayLabel(now: Date): string {
  const hour = now.getHours();
  if (hour < 5) return '深夜';
  if (hour < 11) return '午前';
  if (hour < 17) return '午後';
  if (hour < 22) return '夜';
  return '深夜';
}

export function buildChoiceQuestions(
  experiences: Experience[],
  now = new Date(),
): ChoiceQuestion[] {
  const category = recentCategory(experiences);
  const latest = [...experiences].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )[0];
  const timeLabel = timeOfDayLabel(now);

  const questions: ChoiceQuestion[] = [
    {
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
    },
  ];

  if (category) {
    questions.push({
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
    });
  }

  if (latest) {
    questions.push({
      id: 'since-latest',
      label: `「${experienceTitle(latest)}」のあと、気持ちに一番近いのはどれですか？`,
      context: '直近の経験の続きを聞く質問です。',
      options: [
        'もっとやりたくなった',
        'ほっとした',
        '悔しさが残った',
        '考え方が少し変わった',
        'まだ整理できていない',
      ],
      categories: experienceCategories(latest),
    });
  } else {
    questions.push({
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
    });
  }

  questions.push({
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
  });

  return questions;
}

export const YES_NO_PROMPTS: YesNoPrompt[] = [
  {
    id: 'made-something',
    label: '最近、何かを作りましたか？',
    experienceTitle: '何かを作った',
    experienceBody: '最近、何かを作った経験がある。作ること自体が記録として残る出来事だった。',
    categories: ['趣味', '挑戦'],
  },
  {
    id: 'likes-making',
    label: 'ものを作るのは好きですか？',
    experienceTitle: '作ることが好き',
    experienceBody: 'ものを作ることが好きだと感じている。',
    categories: ['趣味'],
  },
  {
    id: 'helped-someone',
    label: '最近、誰かの役に立てたと感じましたか？',
    experienceTitle: '誰かの役に立てた',
    experienceBody: '最近、誰かの役に立てたと感じた経験がある。',
    categories: ['人間関係'],
  },
  {
    id: 'new-place',
    label: '最近、初めての場所へ行きましたか？',
    experienceTitle: '初めての場所へ行った',
    experienceBody: '最近、初めての場所へ行った経験がある。',
    categories: ['旅', 'イベント'],
  },
  {
    id: 'learned-new',
    label: '最近、新しいことを学んで面白いと思いましたか？',
    experienceTitle: '新しいことを学んで面白かった',
    experienceBody: '最近、新しいことを学んで面白いと感じた経験がある。',
    categories: ['学び'],
  },
  {
    id: 'likes-talking',
    label: '人と話して考えるのは好きですか？',
    experienceTitle: '人と話して考えるのが好き',
    experienceBody: '人と話して考えることが好きだと感じている。',
    categories: ['人間関係'],
  },
  {
    id: 'overcame',
    label: '最近、難しいことを乗り越えましたか？',
    experienceTitle: '難しいことを乗り越えた',
    experienceBody: '最近、難しいことを乗り越えた経験がある。',
    categories: ['挑戦'],
  },
  {
    id: 'want-more',
    label: '今、もっと時間をかけたいことがありますか？',
    experienceTitle: 'もっと時間をかけたいことがある',
    experienceBody: '今、もっと時間をかけたいことがあると感じている。',
    categories: ['挑戦'],
  },
];

export interface YesNoSignal {
  promptId: string;
  answer: Exclude<YesNoAnswer, 'yes'>;
  answeredAt: string;
}
