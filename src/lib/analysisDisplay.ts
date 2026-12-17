import type { AnalysisResult, Experience } from '@/types/analysis';

/**
 * 分析状態から「画面に出してよい結果」を決める純粋ロジック。
 *
 * 再分析中（loading）に前回結果まで消すと、アイデア再生成の直後に
 * アイデアが全消えしたように見え、意味空間・マップ・経験一覧の
 * 「分析済み」表示も一斉に未分析へ戻ってしまう。かといって前回結果を
 * 無言で出し続けると、更新済みの最新結果だと誤認させる。
 * そのため loading 中は前回結果を返しつつ、呼び出し側が
 * isShowingPreviousAnalysisResult で「前回の結果」と明示できるようにする。
 */
export type AnalysisDisplayState =
  | { status: 'idle' }
  | { status: 'loading'; previousResult: AnalysisResult | null }
  | { status: 'done'; result: AnalysisResult }
  | { status: 'error' };

export function displayAnalysisResult(
  state: AnalysisDisplayState,
): AnalysisResult | null {
  if (state.status === 'done') return state.result;
  if (state.status === 'loading') return state.previousResult;
  return null;
}

/**
 * 分析実行ボタンの置き場所。
 *
 * 経験があるのに未分析の時だけ、案内カードの中へ置く。カードは
 * 分析モード表示と「分析の手がかり」の下にあるため、ボタンが画面上部
 * だけだと、案内を読んだ後に上へ戻って探すことになる。主要ボタンは
 * 1画面に1つに保ち、それ以外の状態（分析中・完了・失敗・経験0件）は
 * 従来どおり見出し横に置く。
 */
export type AnalysisRunActionPlacement = 'header' | 'idle-card';

export function analysisRunActionPlacement(
  status: AnalysisDisplayState['status'],
  experienceCount: number,
): AnalysisRunActionPlacement {
  return status === 'idle' && experienceCount > 0 ? 'idle-card' : 'header';
}

/** 表示中の結果が、再分析中の前回結果かどうか。 */
export function isShowingPreviousAnalysisResult(
  state: AnalysisDisplayState,
): boolean {
  return state.status === 'loading' && state.previousResult !== null;
}

/** 表示中結果の入力になった経験ID。旧形式では発見の根拠IDで代用する。 */
export function analyzedExperienceIds(
  result: AnalysisResult | null,
): Set<string> {
  if (!result) return new Set<string>();
  return new Set(
    result.inputExperienceIds ??
      result.discoveries.flatMap((d) => d.evidenceExperienceIds),
  );
}

/**
 * 表示中結果へまだ反映されていない経験数（追加・編集・削除）。
 * 再分析中も前回結果基準で数え、古い発見を最新と誤認しないための表示用。
 */
export function countStaleExperiences(
  experiences: Experience[],
  result: AnalysisResult | null,
): number {
  if (!result) return 0;
  const inputIds = analyzedExperienceIds(result);
  const analyzedAt = result.analyzedAt;
  const changed = experiences.filter(
    (experience) =>
      !inputIds.has(experience.id) ||
      Boolean(
        analyzedAt &&
          experience.updatedAt &&
          experience.updatedAt > analyzedAt,
      ),
  ).length;
  const removed = [...inputIds].filter(
    (id) => !experiences.some((experience) => experience.id === id),
  ).length;
  return changed + removed;
}
