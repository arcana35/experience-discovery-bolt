import type { Experience } from '@/types/analysis';

const STORAGE_KEY = 'eda2026:experiences';

export function loadExperiences(): Experience[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is Experience =>
        typeof e?.id === 'string' &&
        typeof e?.title === 'string' &&
        typeof e?.body === 'string',
    );
  } catch {
    return [];
  }
}

export function saveExperiences(experiences: Experience[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(experiences));
  } catch {
    // 保存失敗時もアプリは続行（メモリ上の状態は保持される）
  }
}

export function clearExperiences(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // noop
  }
}

export function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
