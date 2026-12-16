import type {
  AnalysisResult,
  DiscoveryFeedback,
  Experience,
  IdeaFeedback,
  IdeaStatus,
} from '@/types/analysis';
import type { YesNoSignal } from '@/lib/inputQuestions';

const EXPERIENCES_KEY = 'eda2026:experiences';
const ANALYSIS_KEY = 'eda2026:analysis-result';
const FEEDBACK_KEY = 'eda2026:discovery-feedback';
const IDEA_STATE_KEY = 'eda2026:idea-state';
const IDEA_FEEDBACK_KEY = 'eda2026:idea-feedback';
const YES_NO_SIGNAL_KEY = 'eda2026:yesno-signals';
const YES_NO_ANSWERED_KEY = 'eda2026:yesno-answered';
const CHOICE_RECENT_KEY = 'eda2026:choice-recent-prompts';

export interface IdeaState {
  saved: boolean;
  status: IdeaStatus;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function normalizeExperience(value: unknown): Experience | null {
  if (!value || typeof value !== 'object') return null;
  const e = value as Partial<Experience>;
  if (typeof e.id !== 'string') return null;
  const body = typeof e.body === 'string' ? e.body : '';
  const title =
    typeof e.title === 'string' && e.title.trim()
      ? e.title
      : body.trim().slice(0, 36) || '写真の記録';
  const categories = Array.isArray(e.categories)
    ? e.categories.filter((c): c is string => typeof c === 'string')
    : e.category
      ? [e.category]
      : [];
  return {
    ...e,
    id: e.id,
    title,
    body,
    categories,
    category: categories[0],
    createdAt:
      typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
  } as Experience;
}

export function loadExperiences(): Experience[] {
  const parsed = readJson<unknown[]>(EXPERIENCES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map(normalizeExperience)
    .filter((e): e is Experience => e !== null);
}

export function saveExperiences(experiences: Experience[]): boolean {
  return writeJson(EXPERIENCES_KEY, experiences);
}

export function loadAnalysisResult(): AnalysisResult | null {
  const result = readJson<AnalysisResult | null>(ANALYSIS_KEY, null);
  if (
    !result ||
    !Array.isArray(result.discoveries) ||
    !Array.isArray(result.ideas)
  ) {
    return null;
  }
  return result;
}

export function saveAnalysisResult(result: AnalysisResult | null): boolean {
  if (!result) {
    try {
      localStorage.removeItem(ANALYSIS_KEY);
      return true;
    } catch {
      return false;
    }
  }
  return writeJson(ANALYSIS_KEY, result);
}

export function loadDiscoveryFeedback(): Record<string, DiscoveryFeedback> {
  const value = readJson<Record<string, DiscoveryFeedback>>(FEEDBACK_KEY, {});
  return value && typeof value === 'object' ? value : {};
}

export function saveDiscoveryFeedback(
  value: Record<string, DiscoveryFeedback>,
): boolean {
  return writeJson(FEEDBACK_KEY, value);
}

export function loadIdeaStates(): Record<string, IdeaState> {
  const value = readJson<Record<string, IdeaState>>(IDEA_STATE_KEY, {});
  return value && typeof value === 'object' ? value : {};
}

export function saveIdeaStates(value: Record<string, IdeaState>): boolean {
  return writeJson(IDEA_STATE_KEY, value);
}

export function loadIdeaFeedback(): Record<string, IdeaFeedback> {
  const value = readJson<Record<string, IdeaFeedback>>(IDEA_FEEDBACK_KEY, {});
  return value && typeof value === 'object' ? value : {};
}

export function saveIdeaFeedback(
  value: Record<string, IdeaFeedback>,
): boolean {
  return writeJson(IDEA_FEEDBACK_KEY, value);
}

/** Yes/NoでNo・分からないだった回答。経験としては保存せず、好み信号として軽く残す。 */
export function loadYesNoSignals(): YesNoSignal[] {
  const value = readJson<YesNoSignal[]>(YES_NO_SIGNAL_KEY, []);
  return Array.isArray(value) ? value : [];
}

export function saveYesNoSignals(value: YesNoSignal[]): boolean {
  return writeJson(YES_NO_SIGNAL_KEY, value.slice(-100));
}

export interface YesNoAnsweredRecord {
  answer: 'yes' | 'no' | 'unknown';
  answeredAt: string;
}

export interface YesNoAnsweredState {
  /** 既存データからの移行を済ませたか（リセット後に再移行しないため） */
  migrated: boolean;
  answers: Record<string, YesNoAnsweredRecord>;
}

/** 回答済みYes/No質問。未保存ならnull（初回に既存データから移行する）。 */
export function loadYesNoAnswered(): YesNoAnsweredState | null {
  const value = readJson<YesNoAnsweredState | null>(YES_NO_ANSWERED_KEY, null);
  if (!value || typeof value !== 'object' || typeof value.answers !== 'object' || value.answers === null) {
    return null;
  }
  return { migrated: Boolean(value.migrated), answers: value.answers };
}

export function saveYesNoAnswered(value: YesNoAnsweredState): boolean {
  return writeJson(YES_NO_ANSWERED_KEY, value);
}

/** 直近に出した選択式質問ID（同じ質問の連続回避用）。古い順。 */
export function loadChoiceRecentPromptIds(): string[] {
  const value = readJson<string[]>(CHOICE_RECENT_KEY, []);
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
}

export function saveChoiceRecentPromptIds(value: string[]): boolean {
  return writeJson(CHOICE_RECENT_KEY, value.slice(-12));
}

export function clearAllData(): void {
  try {
    [EXPERIENCES_KEY, ANALYSIS_KEY, FEEDBACK_KEY, IDEA_STATE_KEY, IDEA_FEEDBACK_KEY, YES_NO_SIGNAL_KEY, YES_NO_ANSWERED_KEY, CHOICE_RECENT_KEY].forEach(
      (key) => localStorage.removeItem(key),
    );
  } catch {
    // 保存領域へアクセスできない場合も画面は続行する
  }
}

export function clearExperiences(): void {
  clearAllData();
}

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
