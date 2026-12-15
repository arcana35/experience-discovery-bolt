import type { AdaptationComparison } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import { Columns2, CheckCircle2, Gauge } from 'lucide-react';

interface AdaptationComparisonProps {
  comparison: AdaptationComparison;
}

export default function AdaptationComparison({
  comparison,
}: AdaptationComparisonProps) {
  return (
    <div>
      <PageHeader
        icon={<Columns2 size={20} />}
        title="Adaptation Comparison"
        subtitle="AIの出力を「元の出力」と「改善後の出力」で比較します。改善後の出力は、性格の断定を避け、必ず経験を根拠に示すようになっています。"
      />

      {/* Side-by-side comparison */}
      <div className="grid gap-5 lg:grid-cols-2 mb-8">
        <Card className="p-6">
          <span className="inline-flex rounded-md bg-slate-400/10 px-2.5 py-1 text-[11px] font-medium text-slate-400 ring-1 ring-slate-400/20 mb-4">
            元の出力
          </span>
          <p className="text-sm text-slate-300 leading-relaxed">
            {comparison.original}
          </p>
        </Card>
        <div className="rounded-2xl border border-sky-400/25 bg-gradient-to-br from-sky-400/10 to-cyan-400/5 p-6 shadow-[0_0_30px_rgba(56,189,248,0.08)]">
          <span className="inline-flex rounded-md bg-sky-400/15 px-2.5 py-1 text-[11px] font-medium text-sky-300 ring-1 ring-sky-400/30 mb-4">
            改善後の出力
          </span>
          <p className="text-sm text-slate-100 leading-relaxed">
            {comparison.improved}
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Improvements */}
        <Card className="p-6">
          <h2 className="text-sm font-medium text-slate-200 mb-4 flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-300" />
            改善点
          </h2>
          <ul className="space-y-3">
            {comparison.improvements.map((imp, i) => (
              <li key={i} className="flex gap-2.5 text-sm text-slate-300 leading-relaxed">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/10 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-400/25">
                  {i + 1}
                </span>
                {imp}
              </li>
            ))}
          </ul>
        </Card>

        {/* Evaluation */}
        <Card className="p-6">
          <h2 className="text-sm font-medium text-slate-200 mb-4 flex items-center gap-2">
            <Gauge size={16} className="text-amber-300" />
            評価結果
          </h2>
          <div className="space-y-4">
            {comparison.evaluation.map((ev) => (
              <div key={ev.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-slate-300">{ev.label}</span>
                  <span className="text-xs font-medium text-amber-300">
                    {ev.score}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-700"
                    style={{ width: `${ev.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[11px] text-slate-500 leading-relaxed">
            ※ 評価はモックデータです。API接続後に実際の評価結果が表示されます。
          </p>
        </Card>
      </div>
    </div>
  );
}
