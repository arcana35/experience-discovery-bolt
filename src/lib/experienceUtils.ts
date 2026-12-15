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
  strength: '強み',
  behavior: '行動傾向',
  change: '変化',
  contradiction: '矛盾',
};

export function formatDate(dateStr?: string): string {
  if (!dateStr) return '日時未設定';
  return dateStr;
}

export function countByCategory(experiences: Experience[]): Record<string, number> {
  return experiences.reduce<Record<string, number>>((acc, e) => {
    const key = e.category ?? '未分類';
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
}
