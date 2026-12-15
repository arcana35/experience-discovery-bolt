import { useMemo, useState } from 'react';
import type {
  AdaptationComparison,
  AnalysisResult,
  DiscoveryFeedback,
  Experience,
  IdeaStatus,
} from '@/types/analysis';
import {
  clearAllData,
  createId,
  loadAnalysisResult,
  loadDiscoveryFeedback,
  loadExperiences,
  loadIdeaStates,
  saveAnalysisResult,
  saveDiscoveryFeedback,
  saveExperiences,
  saveIdeaStates,
  type IdeaState,
} from '@/services/experienceStorage';
import { analyzeWithRetry } from '@/services/analysisService';
import { buildMockComparison } from '@/data/mockAnalysis';
import { createSampleExperiences } from '@/data/sampleExperiences';

type AnalysisState =
  | { status: 'idle' }
  | { status: 'loading' }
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
  const [storageError, setStorageError] = useState('');

  const analyzedExperienceIds = useMemo(() => {
    if (analysis.status !== 'done') return new Set<string>();
    return new Set(
      analysis.result.inputExperienceIds ??
        analysis.result.discoveries.flatMap((d) => d.evidenceExperienceIds),
    );
  }, [analysis]);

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

  const runAnalysis = async () => {
    setAnalysis({ status: 'loading' });
    try {
      const result = await analyzeWithRetry(experiences);
      setAnalysis({ status: 'done', result });
      if (!saveAnalysisResult(result)) {
        setStorageError(
          '分析結果をブラウザへ保存できませんでした。画面を閉じると結果が消える場合があります。',
        );
      }
    } catch {
      setAnalysis({
        status: 'error',
        message: '分析に失敗しました。もう一度お試しください。',
      });
    }
  };

  const setFeedback = (discoveryId: string, feedback: DiscoveryFeedback) => {
    const next = { ...discoveryFeedback, [discoveryId]: feedback };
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

  const clearData = () => {
    clearAllData();
    setExperiences([]);
    setAnalysis({ status: 'idle' });
    setDiscoveryFeedback({});
    setIdeaStates({});
    setStorageError('');
  };

  return {
    experiences,
    analysis,
    comparison,
    discoveryFeedback,
    ideaStates,
    analyzedExperienceIds,
    storageError,
    addExperience,
    updateExperience,
    deleteExperience,
    loadSamples,
    runAnalysis,
    setFeedback,
    setIdeaState,
    setIdeaStatus,
    clearData,
  };
}

export default useAppData;
