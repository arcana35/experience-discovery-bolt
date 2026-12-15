import type { AdaptationComparison as ComparisonData } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import { CheckCircle2, Columns2, Gauge } from 'lucide-react';

export default function AdaptationComparison({
  comparison,
}: {
  comparison: ComparisonData;
}) {
  return (
    <div>
      <PageHeader
        icon={<Columns2 size={20} />}
        title="改善比較"
        subtitle="AIの初期出力と、根拠や具体性を強めた改善後の出力を比べます。"
      />
      <p className="mb-6 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-xs leading-relaxed text-amber-100">
        現在はデモデータです。Adaptionの改善処理や評価結果とはまだ接続していません。改善後の出力が必ず優れているとは限らないため、実際の接続後も内容を確認して採用します。
      </p>

      <div className="mb-8 grid gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <span className="mb-4 inline-flex rounded-md bg-slate-400/10 px-2.5 py-1 text-[11px] font-medium text-slate-300 ring-1 ring-slate-300/20">初期出力</span>
          <p className="text-sm leading-relaxed text-slate-300">{comparison.original}</p>
        </Card>
        <div className="rounded-3xl border border-sky-400/25 bg-gradient-to-br from-sky-400/10 to-cyan-400/5 p-6 shadow-[0_0_30px_rgba(56,189,248,0.08)]">
          <span className="mb-4 inline-flex rounded-md bg-sky-400/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 ring-1 ring-sky-300/30">改善後の出力</span>
          <p className="text-sm leading-relaxed text-slate-100">{comparison.improved}</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-100">
            <CheckCircle2 size={16} className="text-emerald-300" /> 改善点
          </h2>
          <ul className="space-y-3">
            {comparison.improvements.map((improvement, index) => (
              <li key={improvement} className="flex gap-2.5 text-sm leading-relaxed text-slate-300">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/10 text-[11px] font-medium text-emerald-200 ring-1 ring-emerald-300/25">{index + 1}</span>
                {improvement}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-6">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-100">
            <Gauge size={16} className="text-amber-300" /> 評価結果（デモ）
          </h2>
          <div className="space-y-4">
            {comparison.evaluation.map((item) => (
              <div key={item.label}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs text-slate-300">{item.label}</span>
                  <span className="text-xs font-medium text-amber-200">{item.score}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-700" style={{ width: `${item.score}%` }} />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[11px] leading-relaxed text-slate-500">評価項目は、根拠との整合性、具体性、新規性、分析の一貫性、アイデアの実用性です。</p>
        </Card>
      </div>
    </div>
  );
}
