import { useMemo } from 'react';
import type { AnalysisState } from '@/hooks/useAppData';
import type { Discovery, DiscoveryFeedback, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import EvidenceLinks from '@/components/EvidenceLinks';
import SignalOverview from '@/components/SignalOverview';
import { buildAnalysisSignals } from '@/lib/analysisSignals';
import { KIND_LABEL, experienceTitle, formatDateTime } from '@/lib/experienceUtils';
import { ArrowRight, RefreshCw, Search, Sparkles } from 'lucide-react';

interface Props {
  experiences: Experience[];
  analysis: AnalysisState;
  feedback: Record<string, DiscoveryFeedback>;
  onRun: () => void;
  onFeedback: (discoveryId: string, feedback: DiscoveryFeedback) => void;
  onGoIdeas: () => void;
  onGoExperience: () => void;
}

const KIND_STYLE: Record<string, string> = {
  interest: 'bg-sky-400/10 text-sky-200 ring-sky-300/25',
  behavior: 'bg-amber-400/10 text-amber-200 ring-amber-300/25',
  motivation: 'bg-rose-400/10 text-rose-200 ring-rose-300/25',
  growth: 'bg-cyan-400/10 text-cyan-200 ring-cyan-300/25',
  hidden: 'bg-violet-400/10 text-violet-200 ring-violet-300/25',
  contradiction: 'bg-fuchsia-400/10 text-fuchsia-200 ring-fuchsia-300/25',
  strength: 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25',
  change: 'bg-cyan-400/10 text-cyan-200 ring-cyan-300/25',
};

const FEEDBACK_OPTIONS: Array<[DiscoveryFeedback, string]> = [
  ['fits', '当てはまる'],
  ['slightly-off', '少し違う'],
  ['does-not-fit', '当てはまらない'],
];

export default function Analysis(props: Props) {
  const result = props.analysis.status === 'done' ? props.analysis.result : null;
  const localSignals = useMemo(
    () => buildAnalysisSignals(props.experiences),
    [props.experiences],
  );
  const signals = result?.signals ?? localSignals;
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
        subtitle="経験を横断して、興味・行動・動機・成長・隠れた共通パターンを仮説として見つけます。性格や能力は断定せず、根拠を必ず示します。"
        action={
          <button
            onClick={props.onRun}
            disabled={props.analysis.status === 'loading' || props.experiences.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RefreshCw size={16} className={props.analysis.status === 'loading' ? 'animate-spin' : ''} />
            {props.analysis.status === 'loading' ? '分析しています…' : result ? 'もう一度分析する' : '分析を実行する'}
          </button>
        }
      />

      {props.experiences.length > 0 && (
        <SignalOverview experiences={props.experiences} signals={signals} />
      )}

      {props.experiences.length === 0 && (
        <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-12 text-center">
          <p className="text-sm text-slate-400">まず経験を記録してください。サンプルでも試せます。</p>
          <button onClick={props.onGoExperience} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">
            経験を記録する <ArrowRight size={16} />
          </button>
        </div>
      )}

      {props.experiences.length > 0 && props.analysis.status === 'idle' && (
        <div className="rounded-3xl border border-white/5 bg-white/[0.03] p-10 text-center">
          <Sparkles className="mx-auto mb-3 text-sky-400/60" size={28} />
          <p className="text-sm text-slate-300">{props.experiences.length}件の経験があります。「分析を実行する」を押してください。</p>
          <p className="mt-2 text-xs text-slate-500">現在はデモ分析です。Adaption Responses APIにはまだ接続していません。</p>
        </div>
      )}

      {props.analysis.status === 'loading' && (
        <div className="grid gap-4 sm:grid-cols-2" aria-label="分析中">
          {[0, 1, 2, 3].map((item) => <div key={item} className="h-48 animate-pulse rounded-3xl border border-white/5 bg-white/[0.04]" />)}
        </div>
      )}

      {props.analysis.status === 'error' && (
        <div className="rounded-3xl border border-rose-400/20 bg-rose-400/5 p-6 text-center">
          <p className="text-sm text-rose-200">{props.analysis.message}</p>
          <button onClick={props.onRun} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10"><RefreshCw size={15} /> 再試行する</button>
        </div>
      )}

      {result && (
        <>
          <p className="mb-6 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-xs leading-relaxed text-amber-100">
            {result.source === 'mock'
              ? '現在はデモ分析で動作しています。Adaption Responses APIにはまだ接続していません。'
              : 'API分析の結果を表示しています。'}
            発見はすべて仮説です。根拠が弱い場合は確信度を低く表示します。
          </p>
          <h2 className="mb-4 text-sm font-medium text-slate-300">発見 <span className="text-slate-500">{result.discoveries.length}件</span></h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {result.discoveries.map((discovery: Discovery, index: number) => {
              const discoveryId = discovery.id ?? `discovery-${index}`;
              const currentFeedback = props.feedback[discoveryId];
              return (
                <Card key={discoveryId} className="flex flex-col p-5 sm:p-6">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    {discovery.kind && (
                      <span className={`rounded-md px-2 py-0.5 text-[11px] ring-1 ${KIND_STYLE[discovery.kind] ?? 'bg-slate-400/10 text-slate-200 ring-slate-300/20'}`}>
                        {KIND_LABEL[discovery.kind] ?? discovery.kind}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">仮説</span>
                    {discovery.confidence && <span className="text-[11px] text-slate-400">確信度：{discovery.confidence}</span>}
                    <span className="ml-auto text-[11px] text-slate-600">{formatDateTime(discovery.discoveredAt ?? result.analyzedAt)}</span>
                  </div>
                  <h3 className="font-medium leading-relaxed text-white">{discovery.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{discovery.description}</p>
                  {discovery.reason && (
                    <p className="mt-3 rounded-xl bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-slate-400">
                      <span className="font-medium text-slate-300">理由：</span>{discovery.reason}
                    </p>
                  )}
                  <EvidenceLinks evidence={byId(discovery.evidenceExperienceIds)} />
                  {discovery.counterEvidenceExperienceIds?.length ? (
                    <EvidenceLinks
                      evidence={byId(discovery.counterEvidenceExperienceIds)}
                      title="反対側の根拠"
                    />
                  ) : (
                    <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
                      反対側の根拠は、今回の記録からは見つかっていません。
                    </p>
                  )}
                  {discovery.signals && (
                    <div className="mt-4 rounded-2xl border border-white/5 bg-white/[0.02] px-3 py-3">
                      <p className="text-xs font-medium text-slate-300">使ったシグナル</p>
                      <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-400">
                        <li>根拠の経験：{discovery.signals.evidenceCount}件</li>
                        {discovery.signals.topicLabel && (
                          <li>話題：{discovery.signals.topicLabel}</li>
                        )}
                        {typeof discovery.signals.relatedness === 'number' && (
                          <li>
                            カテゴリ・言葉の重なり：{discovery.signals.relatedness.toFixed(2)}
                            <span className="text-slate-600">（意味の近さそのものではありません）</span>
                          </li>
                        )}
                        {discovery.signals.emotion && (
                          <li>感情：{discovery.signals.emotion}</li>
                        )}
                        {discovery.signals.timeTrend && (
                          <li>時間の流れ：{discovery.signals.timeTrend}</li>
                        )}
                        {discovery.signals.novelty && (
                          <li>新しさ：{discovery.signals.novelty}</li>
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
                  <div className="mt-5 border-t border-white/5 pt-4">
                    <p className="mb-2 text-xs text-slate-500">この発見はどう感じますか？</p>
                    <div className="flex flex-wrap gap-2">
                      {FEEDBACK_OPTIONS.map(([value, label]) => (
                        <button
                          key={value}
                          onClick={() => props.onFeedback(discoveryId, value)}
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
          <div className="mt-10 text-center">
            <button onClick={props.onGoIdeas} className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/90 px-6 py-3 text-sm font-medium text-white transition hover:bg-emerald-400">
              <Sparkles size={16} /> アイデアを見る <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
