/**
 * アプリ全体で共有する型定義。
 * Adaption Responses API に差し替える際も、この AnalysisResult の形を保ったまま
 * services/analysisService.ts だけを入れ替えれば画面側は無変更で動くようにする。
 */

export type ExperienceCategory =
  | '仕事'
  | '学び'
  | '趣味'
  | '人間関係'
  | '挑戦'
  | '旅'
  | 'イベント'
  | 'その他';

/** ユーザーが入力する1つの経験 */
export interface Experience {
  id: string;
  /** 必須 */
  title: string;
  /** 必須 */
  body: string;
  /** 任意 (YYYY-MM-DD) */
  date?: string;
  /** 任意 */
  category?: ExperienceCategory | string;
  createdAt: string;
}

export type DiscoveryKind =
  | 'interest' // 興味
  | 'strength' // 強み
  | 'behavior' // 行動傾向
  | 'change' // 変化
  | 'contradiction'; // 矛盾

export interface Discovery {
  id?: string;
  title: string;
  description: string;
  evidenceExperienceIds: string[];
  /** カード表示用の任意ラベル。API差し替え後も任意項目として扱う */
  kind?: DiscoveryKind;
}

export interface Idea {
  title: string;
  summary: string;
  reason: string;
  firstStep: string;
  /** 紐づく発見の id（Discovery.id）。任意 */
  relatedDiscoveryIds?: string[];
}

export interface AnalysisResult {
  discoveries: Discovery[];
  ideas: Idea[];
  /** ISO文字列。いつ分析したか */
  analyzedAt: string;
  /** モックフォールバックで生成された結果かどうか（UIで表示に使う） */
  source: 'mock' | 'api';
}

/** Adaptation Comparison 画面で使う比較データ */
export interface AdaptationEvaluation {
  label: string;
  /** 0-100 */
  score: number;
}

export interface AdaptationComparison {
  original: string;
  improved: string;
  improvements: string[];
  evaluation: AdaptationEvaluation[];
}
