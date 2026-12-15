import type { AnalysisState } from '@/hooks/useAppData';
import type { Discovery, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import EvidenceLinks from '@/components/EvidenceLinks';
import { KIND_LABEL } from '@/lib/experienceUtils';
import { Search, RefreshCw, Sparkles, ArrowRight } from 'lucide-react';

interface AnalysisProps {
  experiences: Experience[];
  analysis: AnalysisState;
  onRun: () => void;
  onGoIdeas: () => void;
  onGoExperience: () => void;
}

const KIND_STYLE: Record<string, string> = {
  interest: 'bg-sky-400/10 text-sky-300 ring-sky-400/20',
  strength: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20',
  behavior: 'bg-amber-400/10 text-amber-300 ring-amber-400/20',
  change: 'bg-cyan-400/10 text-cyan-300 ring-cyan-400/20',
  contradiction: 'bg-rose-400/10 text-rose-300 ring-rose-400/20',
};

export default function Analysis({
  experiences,
  analysis,
  onRun,
  onGoIdeas,
  onGoExperience,
}: AnalysisProps) {
  const result = analysis.status === 'done' ? analysis.result : null;

  return (
    <div>
      <PageHeader
        icon={<Search size={20} />}
        title="Analysis"
        subtitle="登録した経験から、共通点や意外なつながりを仮説として見つけます。AIは性格や能力を断定せず、必ず根拠となる経験を示します。"
        action={
          <button
            onClick={onRun}
            disabled={analysis.status === 'loading' || experiences.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-sky-500/20 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <RefreshCw size={16} className={analysis.status === 'loading' ? 'animate-spin' : ''} />
            {analysis.status === 'loading' ? '分析中…' : '分析を実行'}
          </button>
        }
      />

      {experiences.length === 0 && (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-12 text-center">
          <p className="text-slate-400 text-sm">
            まず経験を登録してください。
          </p>
          <button
            onClick={onGoExperience}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
          >
            経験入力へ
            <ArrowRight size={16} />
          </button>
        </div>
      )}

      {experiences.length > 0 && analysis.status === 'idle' && (
        <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-10 text-center">
          <Sparkles className="mx-auto text-sky-400/60 mb-3" size={28} />
          <p className="text-slate-300 text-sm">
            {experiences.length}件の経験があります。「分析を実行」を押してください。
          </p>
        </div>
      )}

      {analysis.status === 'loading' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-white/5 bg-white/[0.04]"
            />
          ))}
        </div>
      )}

      {analysis.status === 'error' && (
        <div className="rounded-2xl border border-rose-400/20 bg-rose-400/5 p-6 text-center">
          <p className="text-sm text-rose-300">{analysis.message}</p>
          <button
            onClick={onRun}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
          >
            <RefreshCw size={15} />
            再試行
          </button>
        </div>
      )}

      {result && (
        <>
          {result.source === 'mock' && (
            <p className="mb-6 rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-xs text-amber-300/90">
              現在はモック分析で動作しています（API未接続のため）。接続後は自動的にAPIの結果に切り替わります。
            </p>
          )}
          <h2 className="text-sm font-medium text-slate-300 mb-4">
            発見 <span className="text-slate-500">{result.discoveries.length}件</span>
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {result.discoveries.map((d: Discovery, i: number) => {
              const evidence = d.evidenceExperienceIds
                .map((id: string) => experiences.find((e: Experience) => e.id === id))
                .filter((e: Experience | undefined): e is Experience => Boolean(e));
              return (
                <Card key={d.id ?? i} className="p-5 flex flex-col">
                  <div className="flex items-center gap-2 mb-3">
                    {d.kind && (
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] ring-1 ${
                          KIND_STYLE[d.kind] ??
                          'bg-slate-400/10 text-slate-300 ring-slate-400/20'
                        }`}
                      >
                        {KIND_LABEL[d.kind] ?? d.kind}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500">仮説</span>
                  </div>
                  <h3 className="font-medium text-white text-sm leading-relaxed">
                    {d.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed flex-1">
                    {d.description}
                  </p>
                  <EvidenceLinks evidence={evidence} />
                </Card>
              );
            })}
          </div>
          <div className="mt-10 text-center">
            <button
              onClick={onGoIdeas}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/90 px-6 py-3 text-sm font-medium text-white hover:bg-emerald-400 transition-colors"
            >
              <Sparkles size={16} />
              アイデアを見る
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
