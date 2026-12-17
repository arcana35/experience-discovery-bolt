import { ANALYSIS_FALLBACK_LABEL } from '@/lib/analysisFallback';
import type { AnalysisResult, Experience } from '@/types/analysis';

/**
 * 発表直前に設定画面で見る短い状態表示。
 * 分析結果そのものは変えず、既存stateから「今見せられるか」だけを言い換える。
 */

export type DemoAnalysisStatus = 'idle' | 'loading' | 'done' | 'error';
export type DemoReadinessTone = 'ok' | 'attention' | 'neutral';

export interface DemoReadinessItem {
  label: string;
  value: string;
  tone: DemoReadinessTone;
  /** 未完了で、次にやることが（再）分析の時だけ付ける。設定画面で発見への導線になる。 */
  nextAction?: 'analysis';
}

export interface DemoReadiness {
  experience: DemoReadinessItem;
  analysis: DemoReadinessItem;
  unreflected: DemoReadinessItem;
  mode: DemoReadinessItem;
  semanticSpace: DemoReadinessItem;
  storage: DemoReadinessItem;
}

interface DemoReadinessInput {
  experienceCount: number;
  analysisStatus: DemoAnalysisStatus;
  analysisResult: AnalysisResult | null;
  staleExperienceCount: number;
  semanticPointCount: number;
  adaptionConfigured: boolean;
  /** localStorage使用量の概算（バイト相当）。測れなければnull */
  storageBytes: number | null;
}

/**
 * localStorage上限の目安。ブラウザにより概ね5〜10MBのため、
 * 小さい方に合わせて早めに気づけるようにする（正確な残量ではない）。
 */
export const STORAGE_GUIDELINE_BYTES = 5 * 1024 * 1024;
/** 目安のこの割合を超えたら、写真追加などで保存失敗しうる段階として注意表示する */
const STORAGE_ATTENTION_RATIO = 0.8;

function buildStorageItem(storageBytes: number | null): DemoReadinessItem {
  if (storageBytes === null) {
    return { label: '保存容量', value: '測れません', tone: 'neutral' };
  }
  const used =
    storageBytes < 1024 * 1024
      ? `約${Math.round(storageBytes / 1024)}KB`
      : `約${(storageBytes / (1024 * 1024)).toFixed(1)}MB`;
  return {
    label: '保存容量',
    value: `${used} / 目安5MB`,
    tone:
      storageBytes >= STORAGE_GUIDELINE_BYTES * STORAGE_ATTENTION_RATIO
        ? 'attention'
        : 'ok',
  };
}

/**
 * 意味空間に実際に出る点数。分析後に削除された経験の点は数えない。
 * ConnectionMapも、現在の経験に無い点は描画しない。
 */
export function countSemanticSpacePoints(
  experiences: Array<Pick<Experience, 'id'>>,
  result: AnalysisResult | null,
): number {
  const embedding = result?.signals?.embedding;
  if (embedding?.source !== 'embedding') return 0;
  const currentIds = new Set(experiences.map((experience) => experience.id));
  return (embedding.projection ?? []).filter((point) =>
    currentIds.has(point.experienceId),
  ).length;
}

export function buildDemoReadiness(input: DemoReadinessInput): DemoReadiness {
  const analyzed = input.analysisStatus === 'done' && Boolean(input.analysisResult);
  const loading = input.analysisStatus === 'loading';
  const fallbackReason = input.analysisResult?.fallbackReason;
  const embeddingSource = input.analysisResult?.signals?.embedding?.source;

  return {
    experience: {
      label: '経験',
      value: `${input.experienceCount}件`,
      tone: input.experienceCount > 0 ? 'ok' : 'attention',
    },
    analysis: {
      label: '分析',
      value: analyzed
        ? '分析済み'
        : loading
          ? '分析中'
          : input.analysisStatus === 'error'
            ? '分析できていません'
            : '未分析',
      tone: analyzed ? 'ok' : loading ? 'neutral' : 'attention',
      ...(analyzed || loading ? {} : { nextAction: 'analysis' as const }),
    },
    unreflected: {
      label: '未反映の変更',
      value: analyzed
        ? input.staleExperienceCount > 0
          ? `${input.staleExperienceCount}件`
          : 'なし'
        : loading
          ? '分析中'
          : '—',
      tone: analyzed
        ? input.staleExperienceCount > 0
          ? 'attention'
          : 'ok'
        : 'neutral',
      ...(analyzed && input.staleExperienceCount > 0
        ? { nextAction: 'analysis' as const }
        : {}),
    },
    mode: {
      label: '分析モード',
      value:
        input.analysisResult?.source === 'api'
          ? 'Adaption'
          : fallbackReason
            ? `デモ（${ANALYSIS_FALLBACK_LABEL[fallbackReason]}で戻り）`
            : analyzed || !input.adaptionConfigured
              ? 'デモ'
              : 'Adaption設定済み',
      tone:
        input.analysisResult?.source === 'api'
          ? 'ok'
          : fallbackReason
            ? 'attention'
            : 'neutral',
    },
    semanticSpace: {
      label: '意味空間',
      value:
        input.semanticPointCount > 0
          ? `表示可（${input.semanticPointCount}点）`
          : loading || !analyzed
            ? '分析後に確認'
            : embeddingSource === 'fallback'
              ? '表示不可（Embedding不可）'
              : '表示不可（点なし）',
      tone:
        input.semanticPointCount > 0
          ? 'ok'
          : loading || !analyzed
            ? 'neutral'
            : 'attention',
      // 表示不可の解消は再分析。未分析時は分析項目側に導線があるため重ねない。
      ...(input.semanticPointCount === 0 && analyzed && !loading
        ? { nextAction: 'analysis' as const }
        : {}),
    },
    storage: buildStorageItem(input.storageBytes),
  };
}
