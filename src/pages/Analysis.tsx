import { useMemo } from 'react';
import type { AnalysisState } from '@/hooks/useAppData';
import type { Discovery, DiscoveryFeedback, EmbeddingPair, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import EvidenceLinks from '@/components/EvidenceLinks';
import SignalOverview from '@/components/SignalOverview';
import FlowSteps from '@/components/FlowSteps';
import { buildAnalysisSignals } from '@/lib/analysisSignals';
import { analysisRunActionPlacement } from '@/lib/analysisDisplay';
import { isAdaptionAnalysisConfigured } from '@/services/analysisService';
import {
  ANALYSIS_FALLBACK_LABEL,
  ANALYSIS_FALLBACK_NOTICE,
} from '@/lib/analysisFallback';
import { KIND_LABEL, experienceTitle, formatDateTime } from '@/lib/experienceUtils';
import { ArrowRight, Network, RefreshCw, Search, Sparkles, X } from 'lucide-react';

interface Props {
  experiences: Experience[];
  analysis: AnalysisState;
  feedback: Record<string, DiscoveryFeedback>;
  staleExperienceCount: number;
  onRun: () => void;
  onCancel: () => void;
  onFeedback: (discoveryId: string, feedback: DiscoveryFeedback | null) => void;
  onGoSpace: () => void;
  onGoIdeas: () => void;
  onGoExperience: () => void;
  onSelectEvidence: (experienceId: string) => void;
  onLoadSamples: () => boolean;
  onLoadSamplesAndAnalyze: () => Promise<boolean>;
}

const KIND_STYLE: Record<string, string> = {
  interest: 'bg-sky-400/10 text-sky-200 ring-sky-300/25',
  behavior: 'bg-white/[0.05] text-slate-200 ring-white/10',
  motivation: 'bg-white/[0.05] text-slate-200 ring-white/10',
  growth: 'bg-white/[0.05] text-slate-200 ring-white/10',
  hidden: 'bg-sky-400/10 text-sky-100 ring-sky-300/25',
  contradiction: 'bg-white/[0.05] text-slate-200 ring-white/10',
  strength: 'bg-white/[0.05] text-slate-200 ring-white/10',
  change: 'bg-white/[0.05] text-slate-200 ring-white/10',
};

const FEEDBACK_OPTIONS: Array<[DiscoveryFeedback, string]> = [
  ['fits', '当てはまる'],
  ['slightly-off', '少し違う'],
  ['does-not-fit', '当てはまらない'],
];

function formatBytes(value?: number): string | null {
  if (!value || value <= 0) return null;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)}MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)}KB`;
  return `${value}B`;
}

const ANALYSIS_STEPS = [
  ['reading', '経験を読む'],
  ['embedding', '意味の近さを計算'],
  ['grouping', '関連経験をまとめる'],
  ['discovering', '発見を作る'],
] as const;

export default function Analysis(props: Props) {
  const result = props.analysis.status === 'done' ? props.analysis.result : null;
  const loadingProgress = props.analysis.status === 'loading' ? props.analysis.progress : null;
  const localSignals = useMemo(
    () => buildAnalysisSignals(props.experiences),
    [props.experiences],
  );
  const signals = result?.signals ?? localSignals;
  // 未分析の案内カードに実行ボタンを置く時は、見出し横と重ねない
  const runActionInIdleCard =
    analysisRunActionPlacement(props.analysis.status, props.experiences.length) ===
    'idle-card';
  const byId = (ids: string[] = []) =>
    ids
      .map((id) => props.experiences.find((experience) => experience.id === id))
      .filter((experience): experience is Experience => Boolean(experience))
      .map((experience) => ({ id: experience.id, title: experienceTitle(experience) }));

  return (
    <div>
      <PageHeader
        icon={<Search size={20} />}
        title="発見"
        subtitle="つながりを、根拠付きで。"
        action={
          runActionInIdleCard ? undefined : (
            <button
              onClick={() => props.onRun()}
              disabled={props.analysis.status === 'loading' || props.experiences.length === 0}
              className="nova-btn-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RefreshCw size={16} className={props.analysis.status === 'loading' ? 'animate-spin' : ''} />
              {props.analysis.status === 'loading' ? '分析しています…' : result ? 'もう一度分析する' : '分析を実行する'}
            </button>
          )
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-2" aria-label="分析モード">
        <span className={`rounded-full px-3 py-1 text-xs ring-1 ${result?.source === 'api' ? 'bg-emerald-400/10 text-emerald-100 ring-emerald-300/30' : 'bg-amber-400/10 text-amber-100 ring-amber-300/25'}`}>
          {result?.source === 'api'
            ? 'Adaption接続済み'
            : result?.fallbackReason
              ? `デモ分析（${ANALYSIS_FALLBACK_LABEL[result.fallbackReason]}）`
              : isAdaptionAnalysisConfigured
                ? 'Adaption接続設定済み（分析時に確認）'
                : 'デモ分析'}
        </span>
        <FlowSteps
          current="discovery"
          onSpace={props.onGoSpace}
          onIdea={props.onGoIdeas}
          className="ml-auto text-xs"
        />
      </div>

      {props.analysis.status === 'done' && props.analysis.notice && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-100" role="alert">
          <span>{props.analysis.notice}</span>
          <button onClick={() => props.onRun()} className="ml-auto rounded-lg bg-rose-400/15 px-3 py-1.5 text-xs font-medium ring-1 ring-rose-300/30 hover:bg-rose-400/25">
            再試行する
          </button>
        </div>
      )}

      {result && props.staleExperienceCount > 0 && props.analysis.status !== 'loading' && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-sm text-amber-100" aria-live="polite">
          <span>分析後に変わった経験が{props.staleExperienceCount}件あります。今の発見にはまだ反映されていません。</span>
          <button onClick={() => props.onRun()} className="ml-auto rounded-lg bg-amber-400/15 px-3 py-1.5 text-xs font-medium ring-1 ring-amber-300/30 hover:bg-amber-400/25">
            再分析する
          </button>
        </div>
      )}

      {props.experiences.length > 0 && (
        <SignalOverview experiences={props.experiences} signals={signals} />
      )}

      {props.experiences.length === 0 && (
        <div className="nova-card border-dashed p-12 text-center">
          <p className="text-sm text-slate-400">まず経験を記録してください。</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <button onClick={() => void props.onLoadSamplesAndAnalyze()} className="inline-flex items-center gap-2 rounded-xl bg-violet-400/10 px-4 py-2.5 text-sm text-violet-100 ring-1 ring-violet-300/25 hover:bg-violet-400/20">
              <Sparkles size={16} /> サンプル6件で分析する
            </button>
            <button onClick={() => props.onGoExperience()} className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">
              経験を記録する <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {props.experiences.length > 0 && props.analysis.status === 'idle' && (
        <div className="nova-card p-10 text-center">
          <Sparkles className="mx-auto mb-3 text-sky-400/60" size={28} />
          <p className="text-sm text-slate-300">{props.experiences.length}件の経験があります。分析すると発見が出ます。</p>
          <p className="mt-2 text-xs text-slate-500">初回だけモデル取得（約135MB）があります。詳細は設定へ。</p>
          {props.experiences.length < 3 && (
            <p className="mt-2 text-xs text-amber-200/80">経験が少ないうちは発見も仮説寄りになります。3件以上あるとつながりが見えやすくなります。</p>
          )}
          <button onClick={() => props.onRun()} className="nova-btn-primary mt-5 min-h-11 px-5">
            <Sparkles size={16} /> 分析を実行する
          </button>
        </div>
      )}

      {loadingProgress && (
        <div className="nova-card p-6" aria-label="分析中" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-medium text-white">分析しています</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{loadingProgress.message}</p>
              <p className="mt-1 text-xs text-slate-500">初回だけモデル取得（約135MB）があります。</p>
            </div>
            <button onClick={() => props.onCancel()} className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">
              <X size={15} /> キャンセル
            </button>
          </div>
          <ol className="mt-5 grid gap-2 sm:grid-cols-4">
            {ANALYSIS_STEPS.map(([stage, label], index) => {
              const currentIndex = ANALYSIS_STEPS.findIndex(([item]) => item === loadingProgress.stage);
              const active = loadingProgress.stage === stage;
              const done = currentIndex > index || loadingProgress.stage === 'fallback';
              return (
                <li key={stage} className={`rounded-2xl px-3 py-2.5 text-xs ring-1 ${active ? 'bg-sky-400/15 text-sky-100 ring-sky-300/40' : done ? 'bg-emerald-400/10 text-emerald-100 ring-emerald-300/25' : 'bg-white/[0.03] text-slate-500 ring-white/5'}`}>
                  {index + 1}. {label}
                </li>
              );
            })}
          </ol>
          {typeof loadingProgress.percent === 'number' && (
            <div className="mt-5">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>{loadingProgress.file ?? 'モデルを準備中'}</span>
                <span>
                  {Math.round(loadingProgress.percent)}%
                  {formatBytes(loadingProgress.loadedBytes) && formatBytes(loadingProgress.totalBytes)
                    ? `（${formatBytes(loadingProgress.loadedBytes)} / ${formatBytes(loadingProgress.totalBytes)}）`
                    : ''}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-sky-400 transition-all" style={{ width: `${Math.max(2, Math.min(100, loadingProgress.percent))}%` }} />
              </div>
            </div>
          )}
        </div>
      )}

      {props.analysis.status === 'error' && (
        <div className="nova-card p-6 text-center">
          <p className="text-sm text-rose-200">{props.analysis.message}</p>
          <button onClick={() => props.onRun()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10"><RefreshCw size={15} /> 再試行する</button>
        </div>
      )}

      {result && (
        <>
          <p className="mb-5 text-xs text-slate-500">
            {result.source === 'api'
              ? 'Adaption分析の結果です。'
              : result.fallbackReason
                ? ANALYSIS_FALLBACK_NOTICE[result.fallbackReason]
                : 'デモ分析の結果です。'}
            {signals.embedding?.source === 'fallback' ? ' Embeddingは使えず軽量判定です。' : ''}
            発見はすべて仮説です。
          </p>
          {signals.embedding?.source === 'embedding' && (
            <details className="nova-card mb-6 px-5 py-4" aria-label="Embeddingで見つけた関係">
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-white marker:text-slate-500">
                <Network size={16} className="text-sky-300" /> 意味の近さで見つけた関係
              </summary>
              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                {([
                  ['近い経験', signals.embedding.closePairs],
                  ['少し離れた経験', signals.embedding.distantPairs],
                  ['対照的な経験', signals.embedding.contrastPairs],
                ] as Array<[string, EmbeddingPair[]]>).map(([label, pairs]) => (
                  <div key={label} className="rounded-2xl bg-white/[0.03] p-4">
                    <h3 className="text-xs font-medium text-slate-200">{label}</h3>
                    {pairs.length > 0 ? (
                      <ul className="mt-3 space-y-3">
                        {pairs.slice(0, 3).map((pair) => {
                          const left = byId([pair.aExperienceId])[0];
                          const right = byId([pair.bExperienceId])[0];
                          if (!left || !right) return null;
                          return (
                            <li key={`${pair.aExperienceId}-${pair.bExperienceId}`} className="text-xs leading-relaxed text-slate-400">
                              <span className="text-slate-200">{left.title}</span>
                              <span className="mx-1 text-sky-300">↔ {pair.similarity.toFixed(2)}</span>
                              <span className="text-slate-200">{right.title}</span>
                              <span className="mt-0.5 block text-[11px] text-slate-600">{pair.reason}</span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-3 text-xs leading-relaxed text-slate-600">今回の経験では候補が見つかりませんでした。</p>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
          <h2 className="mb-4 text-sm font-medium text-slate-300">
            発見 <span className="text-slate-500">{result.discoveries.length}件</span>
            {Object.keys(props.feedback).length > 0 && (
              <span className="ml-2 text-xs font-normal text-slate-500">
                反応済み{result.discoveries.filter((d, i) => props.feedback[d.id ?? `discovery-${i}`]).length}件は次回分析の参考にします
              </span>
            )}
          </h2>
          {result.discoveries.length === 0 && (
            <div className="nova-card border-dashed p-10 text-center">
              <p className="text-sm text-slate-300">今回は、根拠を持って言える発見がまだありませんでした。</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                無理に作らず止めています。違う場面の経験を1件足すか、質問に答えてから再分析すると出やすくなります。
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button onClick={() => props.onGoExperience()} className="nova-btn-primary min-h-11 px-5">
                  経験を1件足す <ArrowRight size={16} />
                </button>
                <button onClick={() => props.onRun()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">
                  <RefreshCw size={15} /> もう一度分析する
                </button>
              </div>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {result.discoveries.map((discovery: Discovery, index: number) => {
              const discoveryId = discovery.id ?? `discovery-${index}`;
              const currentFeedback = props.feedback[discoveryId];
              return (
                <Card key={discoveryId} className="flex flex-col p-6 sm:p-7">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    {discovery.kind && (
                      <span className={`rounded-md px-2 py-0.5 text-[11px] ring-1 ${KIND_STYLE[discovery.kind] ?? 'bg-slate-400/10 text-slate-200 ring-slate-300/20'}`}>
                        {KIND_LABEL[discovery.kind] ?? discovery.kind}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">仮説</span>
                    <span className="ml-auto text-[11px] text-slate-500">根拠 {discovery.evidenceExperienceIds.length}件</span>
                  </div>
                  <h3 className="font-medium leading-relaxed text-white">{discovery.title}</h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-400">{discovery.description}</p>
                  <details className="mt-4">
                    <summary className="cursor-pointer text-xs font-medium text-sky-300 hover:text-sky-200">なぜ？</summary>
                    <div className="mt-3">
                  {discovery.reason && (
                    <p className="mt-3 rounded-xl bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-slate-400">
                      <span className="font-medium text-slate-300">理由：</span>{discovery.reason}
                    </p>
                  )}
                  <EvidenceLinks evidence={byId(discovery.evidenceExperienceIds)} onSelect={props.onSelectEvidence} />
                  {discovery.counterEvidenceExperienceIds?.length ? (
                    <EvidenceLinks
                      evidence={byId(discovery.counterEvidenceExperienceIds)}
                      onSelect={props.onSelectEvidence}
                      title="反対側の根拠"
                    />
                  ) : (
                    <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
                      反対側の根拠は、今回の記録からは見つかっていません。
                    </p>
                  )}
                  {discovery.signals && (
                    <div className="mt-4 rounded-2xl border border-white/5 bg-white/[0.02] px-3 py-3">
                      <p className="text-xs font-medium text-slate-300">なぜこの発見が出たか</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        下の材料は候補を選んだ理由です。発見が正しいことの証明ではありません。
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-400">
                        <li>根拠の経験：{discovery.signals.evidenceCount}件</li>
                        {discovery.signals.topicLabel && (
                          <li>話題のまとまり：{discovery.signals.topicLabel}</li>
                        )}
                        {typeof discovery.signals.relatedness === 'number' && (
                          <li>
                            {discovery.signals.relatednessSource === 'embedding'
                              ? `意味の近さ：${discovery.signals.relatedness.toFixed(2)}`
                              : `カテゴリ・言葉の重なり：${discovery.signals.relatedness.toFixed(2)}`}
                            <span className="text-slate-600">
                              {discovery.signals.relatednessSource === 'embedding'
                                ? '（発見の正しさではありません）'
                                : '（意味の近さそのものではありません）'}
                            </span>
                          </li>
                        )}
                        {discovery.signals.emotion && (
                          <li>感情の推定：{discovery.signals.emotion}</li>
                        )}
                        {discovery.signals.timeTrend && (
                          <li>時系列の変化：{discovery.signals.timeTrend}</li>
                        )}
                        {discovery.signals.novelty && (
                          <li>いつもとの違い：{discovery.signals.novelty}</li>
                        )}
                      </ul>
                    </div>
                  )}
                  {discovery.uncertainty && (
                    <p className="mt-3 rounded-xl bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-100/80 ring-1 ring-amber-300/10">
                      <span className="font-medium">まだ分からないこと：</span>
                      {discovery.uncertainty}
                    </p>
                  )}
                      <p className="mt-3 text-[11px] text-slate-600">
                        {discovery.confidence ? `確信度：${discovery.confidence} ・ ` : ''}
                        {formatDateTime(discovery.discoveredAt ?? result.analyzedAt)}
                      </p>
                    </div>
                  </details>
                  <div className="mt-5 border-t border-white/5 pt-4">
                    <p className="mb-2 text-xs text-slate-500">
                      当てはまりますか？
                      {currentFeedback && (
                        <span className="ml-2 text-emerald-300/90" aria-live="polite">
                          記録しました。次回分析の参考にします（同じボタンをもう一度押すと取り消せます）
                        </span>
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {FEEDBACK_OPTIONS.map(([value, label]) => (
                        <button
                          key={value}
                          onClick={() => props.onFeedback(discoveryId, currentFeedback === value ? null : value)}
                          aria-pressed={currentFeedback === value}
                          className={`rounded-full px-3 py-1.5 text-xs ring-1 transition ${currentFeedback === value ? 'bg-sky-400/20 text-sky-100 ring-sky-300/50' : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
          {result.ideas.length > 0 && (
            <div className="mt-10 text-center">
              <button onClick={() => props.onGoIdeas()} className="nova-btn-primary px-6 py-3">
                <Sparkles size={16} /> アイデア{result.ideas.length}件を見る <ArrowRight size={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
