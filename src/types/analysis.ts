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

export interface ExperienceAnswers {
  yesNo?: Record<string, YesNoAnswer>;
  choices?: string[];
  otherChoice?: string;
  followUps?: Record<string, string>;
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
  sourceType?: 'text' | 'photo' | 'mixed';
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
}

export type IdeaDirection = 'practical' | 'exploratory' | 'unexpected';
export type IdeaStatus = '気になる' | '挑戦予定' | '実行中' | '完了' | '保留';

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
}

export interface AnalysisResult {
  discoveries: Discovery[];
  ideas: Idea[];
  analyzedAt: string;
  source: 'mock' | 'api';
  inputExperienceIds?: string[];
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
