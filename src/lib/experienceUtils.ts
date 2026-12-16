import type { Experience } from '@/types/analysis';

export const CATEGORY_OPTIONS = [
  '仕事',
  '学び',
  '趣味',
  '人間関係',
  '挑戦',
  '旅',
  'イベント',
  'その他',
] as const;

export const KIND_LABEL: Record<string, string> = {
  interest: '興味',
  behavior: '行動傾向',
  motivation: '動機',
  growth: '成長・変化',
  hidden: '隠れた共通パターン',
  contradiction: '矛盾・両面',
  strength: '発揮された力',
  change: '変化',
};

export const YES_NO_QUESTIONS = [
  { id: 'new-challenge', label: '新しいことに挑戦しましたか？' },
  { id: 'cooperation', label: '誰かと協力しましたか？' },
  { id: 'self-started', label: '自分から行動しましたか？' },
  { id: 'unexpected', label: '予想外の発見がありましたか？' },
  { id: 'continue', label: '今後も続けたいと思いましたか？' },
] as const;

export const CHOICE_OPTIONS = [
  '新しい知識を得た',
  '何かを作った',
  '人と協力した',
  '問題を解決した',
  '新しい場所を訪れた',
  '自分の限界に挑戦した',
  '誰かの役に立った',
  '考え方が変わった',
] as const;

export const FOLLOW_UP_QUESTIONS = [
  {
    id: 'impressive-part',
    label: '一番印象に残ったのはどの部分ですか？',
    options: ['考えたこと', '作ったこと', '人と協力したこと', '発表したこと', '新しいことを学んだこと'],
  },
  {
    id: 'feeling',
    label: '終わったあとの気持ちに近いものはどれですか？',
    options: ['楽しかった', 'ほっとした', '悔しかった', 'もっとやりたくなった', 'よく分からない'],
  },
  {
    id: 'next',
    label: '次に似た経験をするなら、どうしたいですか？',
    options: ['同じようにやる', 'やり方を変える', '誰かと一緒にやる', '一人で深める', 'まだ決めていない'],
  },
] as const;

export const SOURCE_LABEL: Record<string, string> = {
  text: '自由記述',
  photo: '写真分析',
  mixed: '写真＋自由記述',
  choice: '選択式質問',
  'yes-no': 'Yes/No質問',
};

export function experienceSourceLabel(experience: Experience): string {
  if (experience.sourceType && SOURCE_LABEL[experience.sourceType]) {
    return SOURCE_LABEL[experience.sourceType];
  }
  if (experience.photo) return '写真分析';
  return '自由記述';
}

export function experienceCategories(experience: Experience): string[] {
  if (experience.categories?.length) return experience.categories;
  return experience.category ? [experience.category] : [];
}

export function experienceTitle(experience: Experience): string {
  return (
    experience.title?.trim() ||
    experience.body.trim().slice(0, 36) ||
    experience.photo?.description?.trim().slice(0, 36) ||
    '写真の記録'
  );
}

export function experienceText(experience: Experience): string {
  const answers = experience.answers;
  return [
    experience.title,
    experience.body,
    experienceCategories(experience).join(' '),
    experience.photo?.description ?? '',
    experience.photo?.aiDescription ?? '',
    answers?.prompt ?? '',
    answers?.selectedOptions?.join(' ') ?? '',
    answers?.choices?.join(' ') ?? '',
    answers?.otherChoice ?? '',
    Object.values(answers?.followUps ?? {}).join(' '),
  ].join(' ');
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '日付未設定';
  const date = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return '未設定';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function countByCategory(
  experiences: Experience[],
): Record<string, number> {
  return experiences.reduce<Record<string, number>>((acc, experience) => {
    const categories = experienceCategories(experience);
    (categories.length ? categories : ['未分類']).forEach((category) => {
      acc[category] = (acc[category] ?? 0) + 1;
    });
    return acc;
  }, {});
}
