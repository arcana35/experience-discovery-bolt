import type {
  AnalysisFallbackReason,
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
import { fallbackReasonFromServerError } from '@/lib/analysisFallback';
import { cleanupAdaptionText } from '@/lib/adaptionOutputCleanup';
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

/** デモ分析へ戻る理由の種別だけを持つエラー。本文は結果へ保存しない。 */
class AnalysisApiError extends Error {
  readonly fallbackReason: AnalysisFallbackReason;

  constructor(message: string, fallbackReason: AnalysisFallbackReason) {
    super(message);
    this.name = 'AnalysisApiError';
    this.fallbackReason = fallbackReason;
  }
}

function fallbackReasonOf(error: unknown): AnalysisFallbackReason {
  if (error instanceof AnalysisApiError) return error.fallbackReason;
  // fetch自体の失敗（ネットワーク・DNS・接続拒否）はTypeErrorになる
  if (error instanceof TypeError) return 'connection-failed';
  return 'unknown';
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
      return {
        ...buildMockAnalysis(experiences, signals, options.preferenceProfile, options.discoveryFeedback),
        fallbackReason: fallbackReasonOf(error),
      };
    }
  }

  // 接続設定が無効な通常のデモ分析にはfallbackReasonを付けない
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

function cleanText(value: unknown, max = 1200): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = cleanupAdaptionText(value).trim().slice(0, max);
  return text || undefined;
}

function cleanStringList(
  value: unknown,
  maxItems = 8,
  maxLength = 80,
  cleanup = true,
): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(
    value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => (cleanup ? cleanupAdaptionText(item) : item).trim().slice(0, maxLength))
      .filter(Boolean),
  )].slice(0, maxItems);
}

/** 位置ではなく内容からIDを作る。再生成で別項目へ前回の反応が付くのを防ぐ。 */
function stableId(prefix: string, parts: string[]): string {
  let hash = 2166136261;
  const text = parts.join('\u0000');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

const DISCOVERY_KINDS = new Set([
  'interest', 'behavior', 'motivation', 'growth', 'hidden', 'contradiction', 'strength', 'change',
]);
const IDEA_DIRECTIONS = new Set(['practical', 'exploratory', 'unexpected']);
const DIFFICULTIES = new Set(['易しい', '普通', '難しい']);
const CONFIDENCES = new Set(['高', '中', '低']);

/** /api/analyze の応答を検証し、根拠IDを入力経験だけへ絞る。未知フィールドは画面へ渡さない。 */
function normalizeApiResult(
  data: unknown,
  experiences: Experience[],
  signals: ReturnType<typeof buildAnalysisSignals>,
): AnalysisResult {
  if (!isRecord(data) || data.source !== 'api') {
    throw new AnalysisApiError('API応答の形式が不正です', 'invalid-response');
  }
  const allIds = new Set(experiences.map((experience) => experience.id));
  // サーバーは入力上限で経験を切り捨てる場合がある。実際に分析へ使われた
  // IDだけを結果へ残し、切り捨て分を「分析済み」と誤表示しない。
  const serverInputIds = validIds(data.inputExperienceIds, allIds);
  const inputExperienceIds =
    serverInputIds.length > 0
      ? serverInputIds
      : experiences.map((experience) => experience.id);
  const allowed = new Set(inputExperienceIds);

  const discoveries: Discovery[] = [];
  const discoveryIds = new Set<string>();
  if (Array.isArray(data.discoveries)) {
    for (const item of data.discoveries.slice(0, 8)) {
      if (!isRecord(item)) continue;
      const title = cleanText(item.title, 160);
      const description = cleanText(item.description, 1200);
      const evidenceExperienceIds = validIds(item.evidenceExperienceIds, allowed).slice(0, 8);
      if (!title || !description || evidenceExperienceIds.length === 0) continue;
      const id = stableId('discovery-api', [title, ...evidenceExperienceIds]);
      if (discoveryIds.has(id)) continue;
      discoveryIds.add(id);
      discoveries.push({
        id,
        title,
        description,
        reason: cleanText(item.reason, 800),
        evidenceExperienceIds,
        counterEvidenceExperienceIds: validIds(item.counterEvidenceExperienceIds, allowed)
          .filter((evidenceId) => !evidenceExperienceIds.includes(evidenceId))
          .slice(0, 8),
        confidence: cleanText(item.confidence, 10) && CONFIDENCES.has(cleanText(item.confidence, 10) as string)
          ? cleanText(item.confidence, 10) as Discovery['confidence']
          : undefined,
        kind: typeof item.kind === 'string' && DISCOVERY_KINDS.has(item.kind)
          ? item.kind as Discovery['kind']
          : undefined,
        uncertainty: cleanText(item.uncertainty, 600),
      });
    }
  }

  const ideas: Idea[] = [];
  const ideaIds = new Set<string>();
  if (Array.isArray(data.ideas)) {
    for (const item of data.ideas.slice(0, 8)) {
      if (!isRecord(item)) continue;
      const title = cleanText(item.title, 160);
      const summary = cleanText(item.summary, 1000);
      const reason = cleanText(item.reason, 800);
      const firstStep = cleanText(item.firstStep, 500);
      const evidenceExperienceIds = validIds(item.evidenceExperienceIds, allowed).slice(0, 8);
      if (!title || !summary || !reason || !firstStep || evidenceExperienceIds.length === 0) continue;
      const id = stableId('idea-api', [title, ...evidenceExperienceIds]);
      if (ideaIds.has(id)) continue;
      ideaIds.add(id);
      ideas.push({
        id,
        title,
        summary,
        reason,
        firstStep,
        direction: typeof item.direction === 'string' && IDEA_DIRECTIONS.has(item.direction)
          ? item.direction as Idea['direction']
          : undefined,
        difficulty: cleanText(item.difficulty, 20) && DIFFICULTIES.has(cleanText(item.difficulty, 20) as string)
          ? cleanText(item.difficulty, 20) as Idea['difficulty']
          : undefined,
        evidenceExperienceIds,
        featureLabels: cleanStringList(item.featureLabels),
        relatedDiscoveryIds: cleanStringList(item.relatedDiscoveryIds, 8, 120, false)
          .filter((discoveryId) => discoveryIds.has(discoveryId)),
        preferenceNote: cleanText(item.preferenceNote, 500),
      });
    }
  }

  if (discoveries.length === 0 || ideas.length === 0) {
    throw new AnalysisApiError('API応答に有効な発見またはアイデアがありません', 'invalid-response');
  }

  return {
    discoveries: attachSignalsToDiscoveries(discoveries, experiences, signals),
    ideas,
    analyzedAt:
      typeof data.analyzedAt === 'string' && data.analyzedAt
        ? data.analyzedAt
        : new Date().toISOString(),
    source: 'api',
    inputExperienceIds,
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
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, API_TIMEOUT_MS);
  const handleAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', handleAbort, { once: true });
  try {
    const res = await fetch(ANALYSIS_API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Nova-Client': 'web' },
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
      // サーバーのエラーコードだけを読み、理由の種別へ落とす（本文は保持しない）
      const body: unknown = await res.json().catch(() => null);
      const code = isRecord(body) ? body.error : undefined;
      throw new AnalysisApiError(
        `API error: ${res.status}`,
        fallbackReasonFromServerError(code, res.status),
      );
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) throw error;
      throw new AnalysisApiError('API応答をJSONとして読めませんでした', 'invalid-response');
    }
    const result = normalizeApiResult(data, experiences, signals);
    return preferenceProfile
      ? { ...result, ideas: applyPreferencesToIdeas(result.ideas, preferenceProfile, { rewrite: false }) }
      : result;
  } catch (error) {
    // 自前のタイムアウトはユーザーキャンセルではない。通常エラーにしてデモ分析へ戻す。
    if (timedOut && !externalSignal?.aborted) {
      throw new AnalysisApiError('Adaption APIが時間内に返りませんでした', 'timeout');
    }
    throw error;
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
  const result = buildMockAnalysis(
    experiences,
    buildAnalysisSignals(experiences),
    options.preferenceProfile,
    options.discoveryFeedback,
  );
  return lastError instanceof AnalysisApiError
    ? { ...result, fallbackReason: lastError.fallbackReason }
    : result;
}
