import type {
  AnalysisResult,
  Discovery,
  Experience,
  Idea,
  DiscoveryFeedbackSummary,
  IdeaPreferenceProfile,
} from '@/types/analysis';
import {
  applyPreferencesToIdeas,
  preferenceSummaryForApi,
} from '@/lib/ideaPreferences';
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
 * Chunk 4準備では、VITE_ADAPTION_ANALYSIS_ENABLED=true の時だけ
 * サーバー側 /api/analyze 経由でAdaption Responses APIを呼ぶ。
 * キー未設定・ローカルVite・API失敗時はモック分析へフォールバックする。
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
  /** アイデアフィードバックから作った最近の好み */
  preferenceProfile?: IdeaPreferenceProfile;
  /** 前回発見への反応。同じ仮説の繰り返しを避ける材料 */
  discoveryFeedback?: DiscoveryFeedbackSummary;
}

/**
 * クライアント側の接続スイッチ。秘密情報ではない。
 * Vercelでサーバー側ADAPTION_API_KEYを設定した後に true にする。
 * 未設定・false の間は /api/analyze を呼ばず、デモ分析だけを使う。
 */
export const isAdaptionAnalysisConfigured =
  import.meta.env.VITE_ADAPTION_ANALYSIS_ENABLED === 'true';

const ANALYSIS_API_ENDPOINT = '/api/analyze';

/** API呼び出しのタイムアウト(ms)。失敗時はモックへフォールバックする */
const API_TIMEOUT_MS = 55_000;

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
    message: isAdaptionAnalysisConfigured
      ? 'Adaptionで発見を作っています。'
      : 'デモ分析で発見を作っています。',
  });

  if (isAdaptionAnalysisConfigured) {
    try {
      return await callApi(experiences, signals, options.signal, options.preferenceProfile, options.discoveryFeedback);
    } catch (error) {
      if (isAbortError(error) || options.signal?.aborted) throw error;
      console.warn(
        '[analysisService] API呼び出しに失敗しました。モック結果にフォールバックします。',
        error,
      );
      return buildMockAnalysis(experiences, signals, options.preferenceProfile, options.discoveryFeedback);
    }
  }

  return buildMockAnalysis(experiences, signals, options.preferenceProfile, options.discoveryFeedback);
}

/**
 * サーバーへ送る経験。写真dataUrlとファイル名は含めず、説明文だけを送る。
 * サーバー側でも同じ除外をもう一度行う。
 */
function toApiExperience(experience: Experience) {
  return {
    id: experience.id,
    title: experience.title,
    body: experience.body,
    date: experience.date,
    categories: experience.categories,
    category: experience.category,
    photo: experience.photo
      ? {
          description: experience.photo.description,
          aiDescription: experience.photo.aiDescription,
        }
      : undefined,
    answers: experience.answers,
    ratings: experience.ratings,
    sourceType: experience.sourceType,
    createdAt: experience.createdAt,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validIds(value: unknown, allowed: Set<string>): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(
    (id): id is string => typeof id === 'string' && allowed.has(id),
  ))];
}

/** /api/analyze の応答を検証し、根拠IDを入力経験だけへ絞る。 */
function normalizeApiResult(
  data: unknown,
  experiences: Experience[],
  signals: ReturnType<typeof buildAnalysisSignals>,
): AnalysisResult {
  if (!isRecord(data) || data.source !== 'api') {
    throw new Error('API応答の形式が不正です');
  }
  const allowed = new Set(experiences.map((experience) => experience.id));

  const discoveries: Discovery[] = [];
  if (Array.isArray(data.discoveries)) {
    for (const item of data.discoveries) {
      if (!isRecord(item)) continue;
      const evidenceExperienceIds = validIds(item.evidenceExperienceIds, allowed);
      if (
        typeof item.title !== 'string' || !item.title.trim() ||
        typeof item.description !== 'string' || !item.description.trim() ||
        evidenceExperienceIds.length === 0
      ) continue;
      discoveries.push({
        ...(item as unknown as Discovery),
        evidenceExperienceIds,
        counterEvidenceExperienceIds: validIds(
          item.counterEvidenceExperienceIds,
          allowed,
        ).filter((id) => !evidenceExperienceIds.includes(id)),
      });
    }
  }

  const ideas: Idea[] = [];
  if (Array.isArray(data.ideas)) {
    for (const item of data.ideas) {
      if (!isRecord(item)) continue;
      if (
        typeof item.title !== 'string' || !item.title.trim() ||
        typeof item.summary !== 'string' || !item.summary.trim() ||
        typeof item.reason !== 'string' || !item.reason.trim() ||
        typeof item.firstStep !== 'string' || !item.firstStep.trim()
      ) continue;
      ideas.push({
        ...(item as unknown as Idea),
        evidenceExperienceIds: validIds(item.evidenceExperienceIds, allowed),
      });
    }
  }

  if (discoveries.length === 0 || ideas.length === 0) {
    throw new Error('API応答に有効な発見またはアイデアがありません');
  }

  return {
    discoveries: attachSignalsToDiscoveries(discoveries, experiences, signals),
    ideas,
    analyzedAt:
      typeof data.analyzedAt === 'string' && data.analyzedAt
        ? data.analyzedAt
        : new Date().toISOString(),
    source: 'api',
    inputExperienceIds: experiences.map((experience) => experience.id),
    // 分析シグナルはローカル計算結果を正として保持する。
    signals,
  };
}

/**
 * サーバー側 /api/analyze を呼ぶ。APIキーはブラウザへ置かない。
 * キー未設定(503)・ローカルVite(404等)・不正応答は呼び出し元でモックへ戻す。
 */
async function callApi(
  experiences: Experience[],
  signals: ReturnType<typeof buildAnalysisSignals>,
  externalSignal?: AbortSignal,
  preferenceProfile?: IdeaPreferenceProfile,
  discoveryFeedback?: DiscoveryFeedbackSummary,
): Promise<AnalysisResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  const handleAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', handleAbort, { once: true });
  try {
    const res = await fetch(ANALYSIS_API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        experiences: experiences.map(toApiExperience),
        signals,
        // 好み要約だけを渡す。性格判定には使わない指示をサーバー側でも付ける。
        ideaPreferences: preferenceProfile
          ? preferenceSummaryForApi(preferenceProfile)
          : undefined,
        discoveryFeedback,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`API error: ${res.status}`);
    }
    const result = normalizeApiResult(await res.json(), experiences, signals);
    return preferenceProfile
      ? { ...result, ideas: applyPreferencesToIdeas(result.ideas, preferenceProfile) }
      : result;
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
