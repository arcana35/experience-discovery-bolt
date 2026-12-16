import { useMemo, useRef, useState } from 'react';
import type {
  AdaptationComparison,
  AnalysisResult,
  DiscoveryFeedback,
  Experience,
  Idea,
  IdeaFeedback,
  DiscoveryFeedbackSummary,
  IdeaStatus,
} from '@/types/analysis';
import { buildIdeaPreferenceProfile } from '@/lib/ideaPreferences';
import {
  clearAllData,
  createId,
  loadAnalysisResult,
  loadDiscoveryFeedback,
  loadExperiences,
  loadIdeaFeedback,
  loadIdeaStates,
  saveAnalysisResult,
  saveDiscoveryFeedback,
  saveExperiences,
  saveIdeaFeedback,
  saveIdeaStates,
  type IdeaState,
} from '@/services/experienceStorage';
import {
  analyzeWithRetry,
  type AnalysisProgress,
} from '@/services/analysisService';
import { clearEmbeddingCache } from '@/services/embeddingService';
import { buildMockComparison } from '@/data/mockAnalysis';
import { createSampleExperiences } from '@/data/sampleExperiences';

type AnalysisState =
  | { status: 'idle' }
  | { status: 'loading'; progress: AnalysisProgress }
  | { status: 'done'; result: AnalysisResult }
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
  const ideaPreferenceProfile = useMemo(
    () => buildIdeaPreferenceProfile(ideaFeedback),
    [ideaFeedback],
  );
  const [storageError, setStorageError] = useState('');
  const analysisAbortRef = useRef<AbortController | null>(null);
  const previousResultRef = useRef<AnalysisResult | null>(
    analysis.status === 'done' ? analysis.result : null,
  );

  const analyzedExperienceIds = useMemo(() => {
    if (analysis.status !== 'done') return new Set<string>();
    return new Set(
      analysis.result.inputExperienceIds ??
        analysis.result.discoveries.flatMap((d) => d.evidenceExperienceIds),
    );
  }, [analysis]);

  /** 分析後に追加・編集・削除された経験数。古い発見を最新と誤認しないための表示用。 */
  const staleExperienceCount = useMemo(() => {
    if (analysis.status !== 'done') return 0;
    const inputIds = new Set(
      analysis.result.inputExperienceIds ??
        analysis.result.discoveries.flatMap((d) => d.evidenceExperienceIds),
    );
    const analyzedAt = analysis.result.analyzedAt;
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
  }, [analysis, experiences]);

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

  const addExperience = (input: ExperienceInput): boolean => {
    const now = new Date().toISOString();
    return persistExperiences([
      ...experiences,
      { ...input, id: createId(), createdAt: now, updatedAt: now },
    ]);
  };

  const updateExperience = (id: string, input: ExperienceInput): boolean => {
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
    return persistExperiences(
      experiences.filter((experience) => experience.id !== id),
    );
  };

  const loadSamples = (): boolean => {
    const existing = new Set(experiences.map((experience) => experience.id));
    const samples = createSampleExperiences().filter(
      (sample) => !existing.has(sample.id),
    );
    if (samples.length === 0) return true;
    return persistExperiences([...experiences, ...samples]);
  };

  const runAnalysis = async (sourceExperiences: Experience[] = experiences) => {
    if (analysis.status === 'done') {
      previousResultRef.current = analysis.result;
    }
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setAnalysis({
      status: 'loading',
      progress: {
        stage: 'reading',
        message: '経験を読み取っています。',
      },
    });
    try {
      const previous = previousResultRef.current;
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
          if (!controller.signal.aborted) {
            setAnalysis({ status: 'loading', progress });
          }
        },
      });
      previousResultRef.current = result;
      setAnalysis({ status: 'done', result });
      if (!saveAnalysisResult(result)) {
        setStorageError(
          '分析結果をブラウザへ保存できませんでした。画面を閉じると結果が消える場合があります。',
        );
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        const previous = previousResultRef.current;
        setAnalysis(
          previous ? { status: 'done', result: previous } : { status: 'idle' },
        );
        return;
      }
      setAnalysis({
        status: 'error',
        message: '分析に失敗しました。もう一度お試しください。',
      });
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
    saveDiscoveryFeedback(next);
  };

  const setIdeaState = (ideaId: string, state: IdeaState) => {
    const next = { ...ideaStates, [ideaId]: state };
    setIdeaStates(next);
    saveIdeaStates(next);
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
      saveIdeaFeedback(next);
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
    saveIdeaFeedback(next);
  };

  /** 好みを反映してアイデアを再生成する（分析の再実行） */
  const regenerateIdeas = () => runAnalysis();

  const clearData = () => {
    analysisAbortRef.current?.abort();
    clearAllData();
    void clearEmbeddingCache().catch(() => {
      // Embeddingキャッシュ削除に失敗しても、経験データ削除は完了として扱う。
    });
    previousResultRef.current = null;
    setExperiences([]);
    setAnalysis({ status: 'idle' });
    setDiscoveryFeedback({});
    setIdeaStates({});
    setIdeaFeedbackState({});
    setStorageError('');
  };

  return {
    experiences,
    analysis,
    comparison,
    discoveryFeedback,
    ideaStates,
    ideaFeedback,
    ideaPreferenceProfile,
    analyzedExperienceIds,
    staleExperienceCount,
    storageError,
    addExperience,
    updateExperience,
    deleteExperience,
    loadSamples,
    loadSamplesAndAnalyze,
    runAnalysis,
    cancelAnalysis,
    setFeedback,
    setIdeaState,
    setIdeaStatus,
    setIdeaFeedback,
    regenerateIdeas,
    clearData,
  };
}

export default useAppData;
