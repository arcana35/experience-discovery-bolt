import type { Experience } from './analysis';

/**
 * 「昔のアイデアとのリンク」画面の型定義。
 * モデル（学習モデル／モック）の応答をそのまま表にできるよう、生テキストと
 * 整形済み結果を分けて持つ。
 */

/** 昔のアイデア（保存済みサンプル3件） */
export interface PastIdea {
  id: string;
  title: string;
  description: string;
  tags: string[];
}

/** 理由ラベル。線の近くに表示する */
export type IdeaLinkReasonLabel = '共通する傾向' | '価値観' | '状況';

/** 新しいアイデアと昔のアイデア1件の関係 */
export interface IdeaLinkRelation {
  pastIdeaId: string;
  related: boolean;
  /** 関係ありのときの理由ラベルと説明 */
  reasonLabel?: IdeaLinkReasonLabel;
  reason?: string;
}

/** 新しいアイデアのノード */
export interface NewIdeaNode {
  title: string;
  description: string;
  tags: string[];
}

/** モデル（モック）の生応答。表示前に formatModelOutput を通す */
export interface IdeaLinkModelResponse {
  /** モデルの生テキスト。4見出しを含む（ゆれ・簡体字を含んでもよい） */
  rawText: string;
  newIdea: NewIdeaNode;
  relations: IdeaLinkRelation[];
  /** 0〜100。モデルの自己申告値 */
  confidencePercent: number;
  uncertainty: string;
}

/** 画面が使う最終結果（rawTextを整形済みの4見出しにしたもの） */
export interface IdeaLinkResult {
  pastIdeas: PastIdea[];
  sourceExperience: Experience;
  newIdea: NewIdeaNode;
  relations: IdeaLinkRelation[];
  /** 整形済み4見出し */
  sections: {
    insight: string;
    relation: string;
    developedIdea: string;
    confidence: string;
  };
  confidenceLevel: '高' | '中' | '低';
  confidencePercent: number;
  uncertainty: string;
  analyzedAt: string;
  /** 整形関数が4見出しへそろえられたか。false のとき rawText をそのまま出す */
  formattedOk: boolean;
  /** 整形に失敗したときだけ入る、モデルの生テキスト（フォールバック表示用） */
  rawText: string;
  /** 応答の由来。model=学習モデル、mock=モック応答 */
  source: 'model' | 'mock';
  /** モデル応答時のモデル名。モック時は null */
  modelName: string | null;
}

export function confidenceLevelFromPercent(percent: number): '高' | '中' | '低' {
  if (percent >= 70) return '高';
  if (percent >= 40) return '中';
  return '低';
}
