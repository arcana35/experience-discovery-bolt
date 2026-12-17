import type { AnalysisFallbackReason } from '@/types/analysis';

/**
 * Adaption接続が有効なのにデモ分析へ戻った理由の表示・分類。
 * 理由そのものは AnalysisResult.fallbackReason に種別だけを保持し、
 * エラー本文やステータス詳細は保存しない。
 */

export const ANALYSIS_FALLBACK_REASONS: readonly AnalysisFallbackReason[] = [
  'not-configured',
  'connection-failed',
  'invalid-response',
  'timeout',
  'unknown',
];

export function isAnalysisFallbackReason(
  value: unknown,
): value is AnalysisFallbackReason {
  return (
    typeof value === 'string' &&
    (ANALYSIS_FALLBACK_REASONS as readonly string[]).includes(value)
  );
}

/** バッジ等に収まる短い表示。 */
export const ANALYSIS_FALLBACK_LABEL: Record<AnalysisFallbackReason, string> = {
  'not-configured': 'キー未設定',
  'connection-failed': '接続失敗',
  'invalid-response': '応答不正',
  timeout: '時間切れ',
  unknown: '理由不明',
};

/** 発見画面の結果行にそのまま置ける一文。 */
export const ANALYSIS_FALLBACK_NOTICE: Record<AnalysisFallbackReason, string> = {
  'not-configured': 'Adaptionのキーが未設定のため、デモ分析の結果です。',
  'connection-failed': 'Adaptionへの接続に失敗したため、デモ分析の結果です。',
  'invalid-response': 'Adaptionの応答を確認できなかったため、デモ分析の結果です。',
  timeout: 'Adaptionの応答が時間内に返らなかったため、デモ分析の結果です。',
  unknown: 'Adaption分析を使えなかったため、デモ分析の結果です。',
};

/**
 * /api/analyze のエラーコード（無ければHTTPステータス）から理由を決める。
 * コードが無い404等は、ローカル開発でAPI自体に届いていない場合を含むため接続失敗。
 * リクエスト自体の不正（400系の既知コード）は接続失敗とは言えないので理由不明。
 */
export function fallbackReasonFromServerError(
  code: unknown,
  status?: number,
): AnalysisFallbackReason {
  switch (code) {
    case 'ADAPTION_NOT_CONFIGURED':
      return 'not-configured';
    case 'ADAPTION_TIMEOUT':
      return 'timeout';
    case 'ADAPTION_INVALID_RESPONSE':
      return 'invalid-response';
    case 'ADAPTION_UPSTREAM_ERROR':
      return 'connection-failed';
    case 'INVALID_REQUEST':
    case 'NO_EXPERIENCES':
    case 'METHOD_NOT_ALLOWED':
      return 'unknown';
    default:
      break;
  }
  if (status === 504) return 'timeout';
  if (status !== undefined && status >= 400 && status < 500 && status !== 404) {
    return 'unknown';
  }
  return 'connection-failed';
}
