import type { AnalysisResult, Experience } from '@/types/analysis';
import { buildMockAnalysis } from '@/data/mockAnalysis';

/**
 * 分析サービス層。
 *
 * 現時点ではモックだが、Adaption Responses API に差し替える際は
 * このファイル内の analyzeExperiences だけを実装し直せばよい。
 * 画面・コンポーネントはこの関数のシグネチャにのみ依存する。
 */

/** Adaption Responses API のエンドポイント。未設定ならモックで動く */
const ANALYSIS_API_ENDPOINT: string | undefined = undefined;

/** API呼び出しのタイムアウト(ms)。失敗時はモックへフォールバックする */
const API_TIMEOUT_MS = 10_000;

/**
 * 経験リストから発見とアイデアを生成する。
 * API失敗時はモック結果にフォールバックし、result.source で判別できる。
 */
export async function analyzeExperiences(
  experiences: Experience[],
): Promise<AnalysisResult> {
  if (experiences.length === 0) {
    return {
      discoveries: [],
      ideas: [],
      analyzedAt: new Date().toISOString(),
      source: 'mock',
    };
  }

  if (ANALYSIS_API_ENDPOINT) {
    try {
      return await callApi(experiences);
    } catch (error) {
      console.warn(
        '[analysisService] API呼び出しに失敗しました。モック結果にフォールバックします。',
        error,
      );
      return buildMockAnalysis(experiences);
    }
  }

  // API未接続: モック分析で一連の流れを動かす
  return buildMockAnalysis(experiences);
}

/**
 * Adaption Responses API への差し替え用プレースホルダ。
 * 接続時は experiences を送り、AnalysisResult 型の応答を受け取る想定。
 */
async function callApi(
  experiences: Experience[],
): Promise<AnalysisResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(ANALYSIS_API_ENDPOINT!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ experiences }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`API error: ${res.status}`);
    }
    const data = (await res.json()) as AnalysisResult;
    if (!Array.isArray(data?.discoveries) || !Array.isArray(data?.ideas)) {
      throw new Error('API応答の形式が不正です');
    }
    return { ...data, source: 'api', analyzedAt: data.analyzedAt ?? new Date().toISOString() };
  } finally {
    clearTimeout(timer);
  }
}

/** 再試行つきラッパー。UIの「再試行」ボタンから使う */
export async function analyzeWithRetry(
  experiences: Experience[],
  retries = 1,
): Promise<AnalysisResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await analyzeExperiences(experiences);
    } catch (error) {
      lastError = error;
    }
  }
  console.warn('[analysisService] 再試行も失敗。モックにフォールバックします。', lastError);
  return buildMockAnalysis(experiences);
}
