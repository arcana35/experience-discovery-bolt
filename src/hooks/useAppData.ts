import { useState } from 'react';
import type {
  AnalysisResult,
  AdaptationComparison,
  Experience,
} from '@/types/analysis';
import {
  loadExperiences,
  saveExperiences,
  createId,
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

interface AppData {
  experiences: Experience[];
  analysis: AnalysisState;
  comparison: AdaptationComparison;
}

function useAppData() {
  const [experiences, setExperiences] = useState<Experience[]>(() =>
    loadExperiences(),
  );
  const [analysis, setAnalysis] = useState<AnalysisState>({ status: 'idle' });
  const [comparison] = useState<AdaptationComparison>(() =>
    buildMockComparison(),
  );

  const updateExperiences = (next: Experience[]) => {
    setExperiences(next);
    saveExperiences(next);
    setAnalysis({ status: 'idle' });
  };

  const addExperience = (input: Omit<Experience, 'id' | 'createdAt'>) => {
    const next: Experience[] = [
      ...experiences,
      {
        ...input,
        id: createId(),
        createdAt: new Date().toISOString(),
      },
    ];
    updateExperiences(next);
  };

  const updateExperience = (id: string, input: Omit<Experience, 'id' | 'createdAt'>) => {
    updateExperiences(
      experiences.map((e) => (e.id === id ? { ...e, ...input } : e)),
    );
  };

  const deleteExperience = (id: string) => {
    updateExperiences(experiences.filter((e) => e.id !== id));
  };

  const loadSamples = () => {
    // 既存のサンプルIDを除いて重複投入を防ぐ
    const existing = new Set(experiences.map((e) => e.id));
    const samples = createSampleExperiences().filter((s) => !existing.has(s.id));
    updateExperiences([...experiences, ...samples]);
  };

  const runAnalysis = async () => {
    setAnalysis({ status: 'loading' });
    try {
      const result = await analyzeWithRetry(experiences);
      setAnalysis({ status: 'done', result });
    } catch {
      setAnalysis({
        status: 'error',
        message: '分析に失敗しました。もう一度お試しください。',
      });
    }
  };

  return {
    experiences,
    analysis,
    comparison,
    addExperience,
    updateExperience,
    deleteExperience,
    loadSamples,
    runAnalysis,
  };
}

export default useAppData;
export type { AppData };
