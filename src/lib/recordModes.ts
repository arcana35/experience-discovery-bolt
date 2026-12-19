import type { ExperienceInputMode } from '@/types/analysis';
import { Camera, ListChecks, PenLine, ThumbsUp } from 'lucide-react';

export type RecordMode = Exclude<ExperienceInputMode, 'detailed'>;

export const RECORD_MODES: Array<{
  id: RecordMode;
  label: string;
  description: string;
  icon: typeof PenLine;
}> = [
  { id: 'free-text', label: '自由記述', description: '思いつくまま書く', icon: PenLine },
  { id: 'photo', label: '写真で記録', description: '写真と一言から記録', icon: Camera },
  { id: 'choice', label: '選択式質問', description: '状況に合わせた質問に選んで答える', icon: ListChecks },
  { id: 'yes-no', label: 'Yes/No質問', description: 'はい、なら経験として残す', icon: ThumbsUp },
];
