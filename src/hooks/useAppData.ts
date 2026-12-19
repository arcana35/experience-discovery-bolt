import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  AdaptationComparison,
  AnalysisResult,
  DiscoveryFeedback,
  Experience,
  Idea,
  IdeaExpansion,
  IdeaFeedback,
  DiscoveryFeedbackSummary,
  IdeaStatus,
} from '@/types/analysis';
import { buildIdeaPreferenceProfile } from '@/lib/ideaPreferences';
import { buildIdeaExpansion } from '@/lib/ideaExpansion';
import {
  analyzedExperienceIds as analyzedIdsOf,
  countStaleExperiences,
  displayAnalysisResult,
  isShowingPreviousAnalysisResult,
} from '@/lib/analysisDisplay';
import {
  clearAllData,
  createId,
  loadAnalysisResult,
  loadDiscoveryFeedback,
  loadExperiences,
  loadIdeaExpansions,
  loadIdeaFeedback,
  loadIdeaStates,
  saveAnalysisResult,
  saveBackupData,
  saveDiscoveryFeedback,
  saveExperiences,
  saveIdeaExpansions,
  saveIdeaFeedback,
  saveIdeaStates,
  type BackupData,
  type IdeaState,
} from '@/services/experienceStorage';
import {
  analyzeWithRetry,
  type AnalysisProgress,
} from '@/services/analysisService';
import { clearEmbeddingCache } from '@/services/embeddingService';
import {
  removeExperience,
  restoreDeletedExperience,
  type DeletedExperience,
} from '@/lib/experienceUndo';
import { buildMockComparison } from '@/data/mockAnalysis';
import { createSampleExperiences } from '@/data/sampleExperiences';

type AnalysisState =
  | { status: 'idle' }
  | {
      status: 'loading';
      progress: AnalysisProgress;
      // 再分析中も前回結果を「前回」と明示して残すための保持分。
      // 消すとアイデア再生成直後に全消えしたように見えてしまう。
      previousResult: AnalysisResult | null;
    }
  | { status: 'done'; result: AnalysisResult; notice?: string }
  | { status: 'error'; message: string };

export type { AnalysisState };

export type ExperienceInput = Omit<Experience, 'id' | 'createdAt'>;

function useAppData() {
  const [experiences, setExperiences] = useState<Experience[]>(() =>
    loadExperiences(),
  );
  const [analysis, setAnalysis] = useState<AnalysisState>(() => {
    const saved = loadAnalysisResult();
    return saved ? { status: 'done', result: saved } : { status: 'idle' };
  });
  const [comparison] = useState<AdaptationComparison>(() =>
    buildMockComparison(),
  );
  const [discoveryFeedback, setDiscoveryFeedback] = useState<
    Record<string, DiscoveryFeedback>
  >(() => loadDiscoveryFeedback());
  const [ideaStates, setIdeaStates] = useState<Record<string, IdeaState>>(() =>
    loadIdeaStates(),
  );
  const [ideaFeedback, setIdeaFeedbackState] = useState<
    Record<string, IdeaFeedback>
  >(() => loadIdeaFeedback());
  const [ideaExpansions, setIdeaExpansions] = useState<
    Record<string, IdeaExpansion>
  >(() => loadIdeaExpansions());
  const ideaPreferenceProfile = useMemo(
    () => buildIdeaPreferenceProfile(ideaFeedback),
    [ideaFeedback],
  );
  const [storageError, setStorageError] = useState('');
  // 直前に削除した経験1件だけ「元に戻す」を受け付ける。次の削除で置き換わり、
  // 前の削除は確定する（トースト表示と期限切れは App 側が担当）。
  const [pendingDeletedExperience, setPendingDeletedExperience] =
    useState<DeletedExperience | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const analysisRunIdRef = useRef(0);
  const previousResultRef = useRef<AnalysisResult | null>(
    analysis.status === 'done' ? analysis.result : null,
  );

  // 再分析中は前回結果を表示対象にする（表示側で「前回」と明示する）。
  const displayResult = displayAnalysisResult(analysis);
  const showingPreviousResult = isShowingPreviousAnalysisResult(analysis);

  const analyzedExperienceIds = useMemo(
    () => analyzedIdsOf(displayResult),
    [displayResult],
  );

  /** 分析後に追加・編集・削除された経験数。古い発見を最新と誤認しないための表示用。 */
  const staleExperienceCount = useMemo(
    () => countStaleExperiences(experiences, displayResult),
    [displayResult, experiences],
  );

  const persistExperiences = (next: Experience[]): boolean => {
    const saved = saveExperiences(next);
    if (!saved) {
      setStorageError(
        '保存容量が足りないため、ブラウザへ保存できませんでした。写真を小さくするか、不要な経験を削除してください。',
      );
      return false;
    }
    setStorageError('');
    setExperiences(next);
    return true;
  };

  /** 小さい状態（反応・保存状態）の保存失敗も、画面へ出して気づけるようにする。 */
  const reportSmallSave = (saved: boolean) => {
    if (!saved) {
      setStorageError(
        '反応や保存状態をブラウザへ保存できませんでした。画面を閉じると消える場合があります。',
      );
    }
  };

  const addExperience = (input: ExperienceInput): boolean => {
    const now = new Date().toISOString();
    return persistExperiences([
      ...experiences,
      { ...input, id: createId(), createdAt: now, updatedAt: now },
    ]);
  };

  const updateExperience = (id: string, input: ExperienceInput): boolean => {
    // 削除・読み込みで対象が消えていたら、保存できたように見せない。
    if (!experiences.some((experience) => experience.id === id)) return false;
    return persistExperiences(
      experiences.map((experience) =>
        experience.id === id
          ? {
              ...experience,
              ...input,
              updatedAt: new Date().toISOString(),
            }
          : experience,
      ),
    );
  };

  const deleteExperience = (id: string): boolean => {
    const removed = removeExperience(experiences, id);
    if (!removed) return false;
    // 保存できなかったら削除自体が成立していないので、undo対象にもしない。
    if (!persistExperiences(removed.next)) return false;
    setPendingDeletedExperience(removed.deleted);
    return true;
  };

  /**
   * 直前の削除を戻す。経験は元の位置・元の updatedAt のまま戻るため、
   * 分析の未反映件数も削除前の状態へ戻る。保存に失敗したら対象を
   * 残して、表示中の「元に戻す」から再試行できるようにする。
   */
  const undoDeleteExperience = (): boolean => {
    if (!pendingDeletedExperience) return false;
    const restored = restoreDeletedExperience(
      experiences,
      pendingDeletedExperience,
    );
    if (!restored) {
      // 同じIDの経験が既に戻っているなら、戻す目的は果たされている。
      setPendingDeletedExperience(null);
      return true;
    }
    if (!persistExperiences(restored)) return false;
    setPendingDeletedExperience(null);
    return true;
  };

  /** 「元に戻す」の期限切れ・閉じる操作で削除を確定する。 */
  const dismissDeletedExperience = useCallback(() => {
    setPendingDeletedExperience(null);
  }, []);

  const loadSamples = (): boolean => {
    const existing = new Set(experiences.map((experience) => experience.id));
    const samples = createSampleExperiences().filter(
      (sample) => !existing.has(sample.id),
    );
    if (samples.length === 0) return true;
    return persistExperiences([...experiences, ...samples]);
  };

  const runAnalysis = async (sourceExperiences: Experience[] = experiences) => {
    // 完了済み結果だけでなく、再分析中に表示している前回結果も引き継ぐ。
    const previous = displayResult ?? previousResultRef.current;
    previousResultRef.current = previous;
    // 前の分析が残っていたら止める。古い完了・失敗が新しい状態を上書きしないよう世代番号でも守る。
    analysisAbortRef.current?.abort();
    const runId = ++analysisRunIdRef.current;
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setAnalysis({
      status: 'loading',
      progress: {
        stage: 'reading',
        message: '経験を読み取っています。',
      },
      previousResult: previous,
    });
    try {
      const discoveryFeedbackSummary: DiscoveryFeedbackSummary | undefined =
        previous && Object.keys(discoveryFeedback).length > 0
          ? {
              fits: previous.discoveries
                .filter((d, i) => discoveryFeedback[d.id ?? `discovery-${i}`] === 'fits')
                .map((d) => d.title),
              slightlyOff: previous.discoveries
                .filter((d, i) => discoveryFeedback[d.id ?? `discovery-${i}`] === 'slightly-off')
                .map((d) => d.title),
              doesNotFit: previous.discoveries
                .filter((d, i) => discoveryFeedback[d.id ?? `discovery-${i}`] === 'does-not-fit')
                .map((d) => d.title),
            }
          : undefined;
      const result = await analyzeWithRetry(sourceExperiences, {
        signal: controller.signal,
        preferenceProfile: ideaPreferenceProfile,
        discoveryFeedback: discoveryFeedbackSummary,
        onProgress: (progress) => {
          if (!controller.signal.aborted && analysisRunIdRef.current === runId) {
            setAnalysis({ status: 'loading', progress, previousResult: previous });
          }
        },
      });
      if (analysisRunIdRef.current !== runId) return;
      previousResultRef.current = result;
      setAnalysis({ status: 'done', result });
      if (!saveAnalysisResult(result)) {
        setStorageError(
          '分析結果をブラウザへ保存できませんでした。画面を閉じると結果が消える場合があります。',
        );
      }
    } catch (error) {
      if (analysisRunIdRef.current !== runId) return;
      if (error instanceof Error && error.name === 'AbortError') {
        const previous = previousResultRef.current;
        setAnalysis(
          previous ? { status: 'done', result: previous } : { status: 'idle' },
        );
        return;
      }
      console.error('[NOVA] 分析に失敗しました。', error);
      const previous = previousResultRef.current;
      if (previous) {
        // 失敗しても前回の発見を消さない。デモ中に画面が空になる方が困る。
        setAnalysis({
          status: 'done',
          result: previous,
          notice:
            '再分析に失敗したため、前回の結果を表示しています。もう一度お試しください。',
        });
      } else {
        setAnalysis({
          status: 'error',
          message: '分析に失敗しました。もう一度お試しください。',
        });
      }
    } finally {
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null;
      }
    }
  };

  /** 1分デモ用: サンプル投入から分析開始までを1操作にする。 */
  const loadSamplesAndAnalyze = async (): Promise<boolean> => {
    const existing = new Set(experiences.map((experience) => experience.id));
    const samples = createSampleExperiences().filter(
      (sample) => !existing.has(sample.id),
    );
    const next = [...experiences, ...samples];
    if (samples.length > 0 && !persistExperiences(next)) return false;
    await runAnalysis(next);
    return true;
  };

  const cancelAnalysis = () => {
    analysisAbortRef.current?.abort();
  };

  const setFeedback = (
    discoveryId: string,
    feedback: DiscoveryFeedback | null,
  ) => {
    const next = { ...discoveryFeedback };
    if (feedback) next[discoveryId] = feedback;
    else delete next[discoveryId];
    setDiscoveryFeedback(next);
    reportSmallSave(saveDiscoveryFeedback(next));
  };

  const setIdeaState = (ideaId: string, state: IdeaState) => {
    const next = { ...ideaStates, [ideaId]: state };
    setIdeaStates(next);
    reportSmallSave(saveIdeaStates(next));
  };

  const setIdeaStatus = (ideaId: string, status: IdeaStatus) => {
    setIdeaState(ideaId, { saved: true, status });
  };

  const setIdeaFeedback = (
    idea: Idea,
    ideaId: string,
    verdict: IdeaFeedback['verdict'] | null,
    reasons: IdeaFeedback['reasons'],
  ) => {
    if (!verdict) {
      const next = { ...ideaFeedback };
      delete next[ideaId];
      setIdeaFeedbackState(next);
      reportSmallSave(saveIdeaFeedback(next));
      return;
    }
    const next: Record<string, IdeaFeedback> = {
      ...ideaFeedback,
      [ideaId]: {
        ideaId,
        ideaTitle: idea.title,
        verdict,
        reasons,
        direction: idea.direction,
        difficulty: idea.difficulty,
        featureLabels: idea.featureLabels ?? [],
        updatedAt: new Date().toISOString(),
      },
    };
    setIdeaFeedbackState(next);
    reportSmallSave(saveIdeaFeedback(next));
  };

  /** 好みを反映してアイデアを再生成する（分析の再実行） */
  const regenerateIdeas = () => runAnalysis();

  /**
   * x²+1: アイデアを拡大し、明日できる次の一歩まで作る。
   * demoでは決定的に生成し、元アイデアとは別に保存する。
   */
  const expandIdea = (idea: Idea, ideaId: string): IdeaExpansion => {
    const expansion = buildIdeaExpansion(
      idea,
      ideaId,
      experiences,
      displayResult?.discoveries ?? [],
      ideaPreferenceProfile,
    );
    const next = { ...ideaExpansions, [ideaId]: expansion };
    setIdeaExpansions(next);
    if (!saveIdeaExpansions(next)) {
      setStorageError('x²+1拡大版をブラウザへ保存できませんでした。画面を閉じると消える場合があります。');
    }
    return expansion;
  };

  const removeIdeaExpansion = (ideaId: string) => {
    const next = { ...ideaExpansions };
    delete next[ideaId];
    setIdeaExpansions(next);
    reportSmallSave(saveIdeaExpansions(next));
  };

  const exportData = (): BackupData & { exportedAt: string } => ({
    exportedAt: new Date().toISOString(),
    experiences,
    analysisResult: analysis.status === 'done' ? analysis.result : previousResultRef.current,
    discoveryFeedback,
    ideaStates,
    ideaFeedback,
    ideaExpansions,
  });

  /**
   * 検証済みバックアップで置き換える。保存に失敗したら画面stateは変えず、
   * 保存先も saveBackupData が元の値へ戻す。成功時は進行中の分析を止め、
   * 古い分析の完了が復元結果を上書きしないようにする。
   */
  const importData = (data: BackupData): boolean => {
    const previous: BackupData = {
      experiences,
      analysisResult:
        analysis.status === 'done' ? analysis.result : previousResultRef.current,
      discoveryFeedback,
      ideaStates,
      ideaFeedback,
      ideaExpansions,
    };
    if (!saveBackupData(data, previous)) {
      setStorageError(
        '保存容量が足りないため、バックアップを読み込めませんでした。写真の多いバックアップは読み込めない場合があります。',
      );
      return false;
    }
    analysisRunIdRef.current += 1;
    analysisAbortRef.current?.abort();
    previousResultRef.current = data.analysisResult;
    // 置き換え前の削除を新しいデータへ復元しないよう、undo対象を捨てる。
    setPendingDeletedExperience(null);
    setExperiences(data.experiences);
    setAnalysis(
      data.analysisResult
        ? { status: 'done', result: data.analysisResult }
        : { status: 'idle' },
    );
    setDiscoveryFeedback(data.discoveryFeedback);
    setIdeaStates(data.ideaStates);
    setIdeaFeedbackState(data.ideaFeedback);
    setIdeaExpansions(data.ideaExpansions);
    setStorageError('');
    return true;
  };

  const clearData = () => {
    analysisRunIdRef.current += 1;
    analysisAbortRef.current?.abort();
    clearAllData();
    void clearEmbeddingCache().catch(() => {
      // Embeddingキャッシュ削除に失敗しても、経験データ削除は完了として扱う。
    });
    previousResultRef.current = null;
    setPendingDeletedExperience(null);
    setExperiences([]);
    setAnalysis({ status: 'idle' });
    setDiscoveryFeedback({});
    setIdeaStates({});
    setIdeaFeedbackState({});
    setIdeaExpansions({});
    setStorageError('');
  };

  return {
    experiences,
    analysis,
    displayAnalysisResult: displayResult,
    showingPreviousResult,
    comparison,
    discoveryFeedback,
    ideaStates,
    ideaFeedback,
    ideaExpansions,
    ideaPreferenceProfile,
    analyzedExperienceIds,
    staleExperienceCount,
    storageError,
    pendingDeletedExperience,
    addExperience,
    updateExperience,
    deleteExperience,
    undoDeleteExperience,
    dismissDeletedExperience,
    loadSamples,
    loadSamplesAndAnalyze,
    runAnalysis,
    cancelAnalysis,
    setFeedback,
    setIdeaState,
    setIdeaStatus,
    setIdeaFeedback,
    expandIdea,
    removeIdeaExpansion,
    regenerateIdeas,
    exportData,
    importData,
    clearData,
  };
}

export default useAppData;
