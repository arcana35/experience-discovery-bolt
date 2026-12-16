import type { AnalysisResult, Experience } from '@/types/analysis';
import { buildMockAnalysis } from '@/data/mockAnalysis';
import {
  attachSignalsToDiscoveries,
  buildAnalysisSignals,
} from '@/lib/analysisSignals';
import {
  getExperienceEmbeddings,
  type EmbeddingProgress,
} from '@/services/embeddingService';

/**
 * 分析サービス層。
 *
 * Chunk 2では、分析実行時だけブラウザ内Embeddingを計算し、
 * 意味の近さ・話題クラスター・新しさをシグナルへ反映する。
 * Adaption Responses APIはまだ接続しておらず、発見とアイデアはモック。
 * Embedding失敗時はChunk 1のカテゴリ・キーワード判定へフォールバックする。
 */

export type AnalysisStage =
  | 'reading'
  | 'embedding'
  | 'grouping'
  | 'discovering'
  | 'fallback';

export interface AnalysisProgress {
  stage: AnalysisStage;
  message: string;
  percent?: number;
  loadedBytes?: number;
  totalBytes?: number;
  file?: string;
}

export interface AnalyzeOptions {
  signal?: AbortSignal;
  onProgress?: (progress: AnalysisProgress) => void;
}

/** Adaption Responses API のエンドポイント。未設定ならモックで動く */
const ANALYSIS_API_ENDPOINT: string | undefined = undefined;

/** API呼び出しのタイムアウト(ms)。失敗時はモックへフォールバックする */
const API_TIMEOUT_MS = 10_000;

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

function reportEmbeddingProgress(
  progress: EmbeddingProgress,
  options: AnalyzeOptions,
): void {
  options.onProgress?.({
    stage: 'embedding',
    message: progress.message,
    percent: progress.percent,
    loadedBytes: progress.loadedBytes,
    totalBytes: progress.totalBytes,
    file: progress.file,
  });
}

export async function analyzeExperiences(
  experiences: Experience[],
  options: AnalyzeOptions = {},
): Promise<AnalysisResult> {
  options.onProgress?.({
    stage: 'reading',
    message: '経験を読み取っています。',
  });

  if (experiences.length === 0) {
    return {
      discoveries: [],
      ideas: [],
      analyzedAt: new Date().toISOString(),
      source: 'mock',
      inputExperienceIds: [],
      signals: buildAnalysisSignals([]),
    };
  }

  let signals;
  try {
    const embeddings = await getExperienceEmbeddings(experiences, {
      signal: options.signal,
      onProgress: (progress) => reportEmbeddingProgress(progress, options),
    });
    options.onProgress?.({
      stage: 'grouping',
      message: '関連する経験をまとめています。',
      percent: 100,
    });
    signals = buildAnalysisSignals(experiences, { embeddings });
  } catch (error) {
    if (isAbortError(error) || options.signal?.aborted) throw error;
    const reason =
      error instanceof Error
        ? error.message
        : 'Embeddingモデルを利用できませんでした。';
    console.warn(
      '[analysisService] Embeddingに失敗しました。カテゴリ・キーワード判定へフォールバックします。',
      error,
    );
    options.onProgress?.({
      stage: 'fallback',
      message:
        'Embeddingを使えなかったため、カテゴリ・キーワード判定で分析を続けます。',
    });
    signals = buildAnalysisSignals(experiences, {
      embeddingFallbackReason: reason,
    });
  }

  options.onProgress?.({
    stage: 'discovering',
    message: '発見を作っています。',
  });

  if (ANALYSIS_API_ENDPOINT) {
    try {
      return await callApi(experiences, signals, options.signal);
    } catch (error) {
      if (isAbortError(error) || options.signal?.aborted) throw error;
      console.warn(
        '[analysisService] API呼び出しに失敗しました。モック結果にフォールバックします。',
        error,
      );
      return buildMockAnalysis(experiences, signals);
    }
  }

  return buildMockAnalysis(experiences, signals);
}

/**
 * Adaption Responses API への差し替え用プレースホルダ。
 * 接続時は experiences と分析シグナルを送り、AnalysisResult 型の応答を受け取る想定。
 * APIキーはブラウザへ置かず、サーバー側で保持する。
 */
async function callApi(
  experiences: Experience[],
  signals: ReturnType<typeof buildAnalysisSignals>,
  externalSignal?: AbortSignal,
): Promise<AnalysisResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  const handleAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', handleAbort, { once: true });
  try {
    const res = await fetch(ANALYSIS_API_ENDPOINT!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ experiences, signals }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`API error: ${res.status}`);
    }
    const data = (await res.json()) as AnalysisResult;
    if (!Array.isArray(data?.discoveries) || !Array.isArray(data?.ideas)) {
      throw new Error('API応答の形式が不正です');
    }
    const resultSignals = data.signals ?? signals;
    return {
      ...data,
      discoveries: attachSignalsToDiscoveries(
        data.discoveries,
        experiences,
        resultSignals,
      ),
      signals: resultSignals,
      source: 'api',
      analyzedAt: data.analyzedAt ?? new Date().toISOString(),
      inputExperienceIds:
        data.inputExperienceIds ?? experiences.map((experience) => experience.id),
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', handleAbort);
  }
}

/** 再試行つきラッパー。キャンセル時は再試行しない。 */
export async function analyzeWithRetry(
  experiences: Experience[],
  options: AnalyzeOptions = {},
  retries = 0,
): Promise<AnalysisResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await analyzeExperiences(experiences, options);
    } catch (error) {
      if (isAbortError(error) || options.signal?.aborted) throw error;
      lastError = error;
    }
  }
  console.warn('[analysisService] 再試行も失敗。モックにフォールバックします。', lastError);
  return buildMockAnalysis(experiences);
}
