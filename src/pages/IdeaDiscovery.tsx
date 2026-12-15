import type { AnalysisResult, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import { Lightbulb, ArrowRight, Footprints } from 'lucide-react';

interface IdeaDiscoveryProps {
  experiences: Experience[];
  result: AnalysisResult | null;
  onGoAnalysis: () => void;
}

export default function IdeaDiscovery({
  experiences,
  result,
  onGoAnalysis,
}: IdeaDiscoveryProps) {
  if (!result || result.ideas.length === 0) {
    return (
      <div>
        <PageHeader
          icon={<Lightbulb size={20} />}
          title="Idea Discovery"
          subtitle="発見をもとに、2026年の新しい挑戦のアイデアを提案します。"
        />
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-12 text-center">
          <p className="text-slate-400 text-sm">
            まず分析を実行してください。
          </p>
          <button
            onClick={onGoAnalysis}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
          >
            分析へ
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        icon={<Lightbulb size={20} />}
        title="Idea Discovery"
        subtitle="発見をもとに、2026年の新しい挑戦のアイデアを提案します。あなたの経験をつなげて作った仮説です。"
      />
      <div className="grid gap-5 lg:grid-cols-2">
        {result.ideas.map((idea, i) => {
          const related = (idea.relatedDiscoveryIds ?? [])
            .map((id) => result.discoveries.find((d) => d.id === id))
            .filter((d): d is NonNullable<typeof d> => Boolean(d));
          const evidenceTitles = related.flatMap((d) =>
            d.evidenceExperienceIds
              .map((eid) => experiences.find((e) => e.id === eid)?.title)
              .filter((t): t is string => Boolean(t)),
          );
          return (
            <Card key={i} className="p-6 flex flex-col">
              <span className="mb-3 inline-flex w-fit rounded-md bg-emerald-400/10 px-2 py-0.5 text-[11px] text-emerald-300 ring-1 ring-emerald-400/20">
                アイデア {i + 1}
              </span>
              <h3 className="text-lg font-semibold text-white leading-snug">
                {idea.title}
              </h3>
              <p className="mt-2.5 text-sm text-slate-300 leading-relaxed">
                {idea.summary}
              </p>

              <div className="mt-5 space-y-4 text-sm">
                <div>
                  <p className="text-xs font-medium text-sky-300/80 mb-1">理由</p>
                  <p className="text-slate-400 leading-relaxed">{idea.reason}</p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300/80 mb-1">
                    <Footprints size={13} />
                    最初の一歩
                  </p>
                  <p className="rounded-xl bg-emerald-400/5 ring-1 ring-emerald-400/15 px-4 py-3 text-slate-200 leading-relaxed">
                    {idea.firstStep}
                  </p>
                </div>
                {related.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-1.5">
                      関連する発見
                    </p>
                    <ul className="space-y-1.5">
                      {related.map((d) => (
                        <li
                          key={d.id ?? d.title}
                          className="text-xs text-slate-300 leading-relaxed"
                        >
                          <span className="text-slate-500 mr-1.5">→</span>
                          {d.title}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {evidenceTitles.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-1.5">
                      根拠となった経験
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {Array.from(new Set(evidenceTitles)).map((t) => (
                        <span
                          key={t}
                          className="rounded-lg bg-sky-400/10 px-3 py-1.5 text-xs text-sky-200 ring-1 ring-sky-400/20"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
