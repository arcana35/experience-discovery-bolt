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

export type YesNoAnswer = 'yes' | 'no' | 'unknown';

export interface ExperiencePhoto {
  /** 縮小済み画像の data URL。外部送信はしない。 */
  dataUrl: string;
  name?: string;
  /** ユーザーが書いた短い説明 */
  description?: string;
  /** デモ写真分析の説明。ユーザーが修正できる。 */
  aiDescription?: string;
}

export type ExperienceInputMode = 'free-text' | 'photo' | 'choice' | 'yes-no' | 'detailed';

export interface ExperienceAnswers {
  yesNo?: Record<string, YesNoAnswer>;
  choices?: string[];
  otherChoice?: string;
  followUps?: Record<string, string>;
  /** どの入力方式で記録したか */
  inputMode?: ExperienceInputMode;
  /** 選択式・Yes/Noで出された質問文 */
  prompt?: string;
  /** 質問の識別子 */
  promptId?: string;
  /** 選択式で選んだ回答 */
  selectedOptions?: string[];
}

export interface ExperienceRatings {
  fun?: number;
  difficulty?: number;
  retry?: number;
  initiative?: number;
}

/** ユーザーが入力する1つの経験 */
export interface Experience {
  id: string;
  /** 任意入力。空の場合は本文や写真説明から表示用タイトルを補う。 */
  title: string;
  /** 自由記述。写真だけの記録では空でもよい。 */
  body: string;
  date?: string;
  /** 旧データ互換用の単一カテゴリ */
  category?: ExperienceCategory | string;
  /** 現在の複数カテゴリ */
  categories?: string[];
  photo?: ExperiencePhoto;
  answers?: ExperienceAnswers;
  ratings?: ExperienceRatings;
  sourceType?: 'text' | 'photo' | 'mixed' | 'choice' | 'yes-no';
  createdAt: string;
  updatedAt?: string;
}

export type DiscoveryKind =
  | 'interest'
  | 'behavior'
  | 'motivation'
  | 'growth'
  | 'hidden'
  | 'contradiction'
  // 旧モック結果との互換用
  | 'strength'
  | 'change';

export type DiscoveryFeedback = 'fits' | 'slightly-off' | 'does-not-fit';

/** 前回発見への反応の要約。次回分析で同じ仮説を繰り返さないための材料。 */
export interface DiscoveryFeedbackSummary {
  fits: string[];
  slightlyOff: string[];
  doesNotFit: string[];
}

export type SignalConfidence = '高' | '中' | '低';

/**
 * 経験文と評価から推定する感情シグナル。
 * 人格・能力・健康状態の判定ではなく、分析候補を作るための補助情報。
 */
export interface EmotionSignal {
  experienceId: string;
  /** -1: つらい寄り、0: 中立、1: 前向き寄り */
  valence: number;
  /** 0: 落ち着いている、1: 感情の強さが大きい */
  arousal: number;
  labels: string[];
  confidence: SignalConfidence;
  source: 'rating' | 'text-rule' | 'rating+text-rule' | 'model';
  evidence: string[];
}

export interface TimeBucket {
  /** 週は月曜日、月は1日を表すISO日付 */
  startAt: string;
  label: string;
  count: number;
  averageValence: number | null;
  experienceIds: string[];
}

export type TimeTrend =
  | 'increasing'
  | 'stable'
  | 'decreasing'
  | 'new'
  | 'resolved'
  | 'insufficient-data';

export interface TimeSignal {
  topicId: string;
  label: string;
  recentCount: number;
  previousCount: number;
  trend: TimeTrend;
  firstSeenAt: string;
  lastSeenAt: string;
  durationDays: number;
  evidenceExperienceIds: string[];
  confidence: SignalConfidence;
  note: string;
}

/**
 * 「いつもと違う経験」候補。
 * 異常や問題の判定ではなく、新しい関心や変化に気づくための材料。
 */
export interface NoveltySignal {
  experienceId: string;
  noveltyScore: number;
  reasons: string[];
  nearestExperienceIds: string[];
  confidence: SignalConfidence;
  method: 'category-keyword-rating' | 'embedding-distance';
}

/**
 * 話題クラスター。
 * Embeddingが使える時は意味の近さ、失敗時はカテゴリとキーワードで作る。
 */
export interface TopicCluster {
  id: string;
  label: string;
  experienceIds: string[];
  representativeExperienceIds: string[];
  keywords: string[];
  /** クラスター内の平均cosine similarity。単独経験では未設定。 */
  averageSimilarity?: number;
  firstSeenAt: string;
  lastSeenAt: string;
  source: 'category-keyword' | 'embedding';
  confidence: SignalConfidence;
}

export interface ExperienceEmbedding {
  experienceId: string;
  model: string;
  dimensions: number;
  vector: number[];
  sourceHash: string;
  updatedAt: string;
}

export type EmbeddingRelationKind = 'close' | 'distant' | 'contrast';

export interface EmbeddingPair {
  aExperienceId: string;
  bExperienceId: string;
  /** cosine similarity。発見の正しさではなく、意味の近さの目安。 */
  similarity: number;
  relation: EmbeddingRelationKind;
  reason: string;
}

export interface RelatedExperience {
  experienceId: string;
  similarity: number;
}

export interface SemanticPoint {
  experienceId: string;
  /** PCAで2次元へ射影した座標。軸自体に固定した意味はない。 */
  x: number;
  y: number;
  topicId?: string;
}

export interface EmbeddingSignals {
  model: string;
  dimensions: number;
  source: 'embedding' | 'fallback';
  pairs: EmbeddingPair[];
  closePairs: EmbeddingPair[];
  distantPairs: EmbeddingPair[];
  contrastPairs: EmbeddingPair[];
  relatedByExperience: Record<string, RelatedExperience[]>;
  /** 経験ベクトルの2次元射影（意味空間表示用） */
  projection?: SemanticPoint[];
  fallbackReason?: string;
}

export interface DiscoverySignals {
  /** Embedding成功時は意味の近さ、失敗時はカテゴリ・キーワードの重なり。 */
  relatedness?: number;
  relatednessSource?: 'embedding' | 'category-keyword';
  emotion?: string;
  timeTrend?: string;
  novelty?: string;
  topicLabel?: string;
  evidenceCount: number;
}

export interface AnalysisSignals {
  emotions: EmotionSignal[];
  weekly: TimeBucket[];
  monthly: TimeBucket[];
  timeTopics: TimeSignal[];
  novelty: NoveltySignal[];
  topics: TopicCluster[];
  generatedAt: string;
  method: 'lightweight-rules' | 'embedding+lightweight-rules';
  embedding?: EmbeddingSignals;
  limitations: string[];
}

export interface Discovery {
  id?: string;
  title: string;
  description: string;
  reason?: string;
  evidenceExperienceIds: string[];
  counterEvidenceExperienceIds?: string[];
  confidence?: '高' | '中' | '低';
  discoveredAt?: string;
  kind?: DiscoveryKind;
  signals?: DiscoverySignals;
  uncertainty?: string;
}

export type IdeaDirection = 'practical' | 'exploratory' | 'unexpected';
export type IdeaStatus = '気になる' | '挑戦予定' | '実行中' | '完了' | '保留';

export type IdeaFeedbackVerdict = 'want' | 'slightly-off' | 'not-interested';
export type IdeaFeedbackReason =
  | 'fits-me'
  | 'too-hard'
  | 'time-consuming'
  | 'fresh'
  | 'already-done'
  | 'not-now';

export interface IdeaFeedback {
  ideaId: string;
  ideaTitle: string;
  verdict: IdeaFeedbackVerdict;
  reasons: IdeaFeedbackReason[];
  direction?: IdeaDirection;
  difficulty?: Idea['difficulty'];
  featureLabels: string[];
  updatedAt: string;
}

/** フィードバックから作る「最近の好み」。性格判定ではない。 */
export interface IdeaPreferenceProfile {
  feedbackCount: number;
  likedDirections: Array<{ direction: IdeaDirection; score: number }>;
  avoidedDirections?: Array<{ direction: IdeaDirection; score: number }>;
  likedLabels: Array<{ label: string; score: number }>;
  avoidedLabels: Array<{ label: string; score: number }>;
  preferredDifficulty?: Idea['difficulty'];
  reasonCounts: Partial<Record<IdeaFeedbackReason, number>>;
  summary: string;
}

export interface Idea {
  id?: string;
  title: string;
  summary: string;
  reason: string;
  firstStep: string;
  direction?: IdeaDirection;
  difficulty?: '易しい' | '普通' | '難しい';
  evidenceExperienceIds?: string[];
  featureLabels?: string[];
  relatedDiscoveryIds?: string[];
  /** 好みプロファイルを反映した理由（フィードバックがある場合） */
  preferenceNote?: string;
}

/**
 * 目玉機能「x²+1」の結果。2026 = 45² + 1 にちなみ、
 * x² = 元のアイデアを深める・組み合わせる・大きくする、
 * +1 = 明日できる次の一歩、として分けて持つ。
 * 元のアイデアとは別に保存するため、既存の分析結果形式は壊さない。
 */
export interface IdeaExpansion {
  id: string;
  sourceIdeaId: string;
  sourceIdeaTitle: string;
  expandedTitle: string;
  expandedSummary: string;
  expansionReason: string;
  /** +1: 明日できる具体行動 */
  nextStep: string;
  evidenceExperienceIds: string[];
  direction?: IdeaDirection;
  difficulty?: Idea['difficulty'];
  featureLabels: string[];
  relatedDiscoveryIds: string[];
  createdAt: string;
  source: 'demo' | 'api';
}

/**
 * Adaption接続が有効なのにデモ分析へ戻った理由の種別。
 * 接続設定が無効で通常どおりデモ分析した場合は付けない（警告を増やさない）。
 */
export type AnalysisFallbackReason =
  | 'not-configured'
  | 'connection-failed'
  | 'invalid-response'
  | 'timeout'
  | 'unknown';

export interface AnalysisResult {
  discoveries: Discovery[];
  ideas: Idea[];
  analyzedAt: string;
  source: 'mock' | 'api';
  /** source='mock' かつAdaption呼び出しに失敗して戻った時だけ付く。旧保存データには無い。 */
  fallbackReason?: AnalysisFallbackReason;
  inputExperienceIds?: string[];
  signals?: AnalysisSignals;
}

export interface AdaptationEvaluation {
  label: string;
  score: number;
}

export interface AdaptationComparison {
  original: string;
  improved: string;
  improvements: string[];
  evaluation: AdaptationEvaluation[];
}
