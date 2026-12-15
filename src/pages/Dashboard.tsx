import type { AnalysisResult, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import { countByCategory } from '@/lib/experienceUtils';
import {
  LayoutDashboard,
  BookOpen,
  Sparkles,
  TrendingUp,
  ArrowRight,
  Plus,
  Search,
  Layers,
} from 'lucide-react';

interface DashboardProps {
  experiences: Experience[];
  result: AnalysisResult | null;
  onGoExperience: () => void;
  onGoAnalysis: () => void;
  onGoIdeas: () => void;
}

export default function Dashboard({
  experiences,
  result,
  onGoExperience,
  onGoAnalysis,
  onGoIdeas,
}: DashboardProps) {
  const categories = countByCategory(experiences);
  const topCategories = Object.entries(categories)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const latestIdea = result?.ideas[0];
  const latestDiscovery = result?.discoveries[0];

  return (
    <div>
      <PageHeader
        icon={<LayoutDashboard size={20} />}
        title="2026 — Experience Discovery AI"
        subtitle="入力した経験同士の共通点や意外なつながりをAIが発見し、新しい挑戦のアイデアを提案します。性格診断ではなく、経験の見方が変わることを目的にしています。"
      />

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-3 mb-6">
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-sky-400/10 p-2.5 text-sky-300 ring-1 ring-sky-400/20">
              <BookOpen size={18} />
            </div>
            <div>
              <p className="text-xs text-slate-400">登録した経験</p>
              <p className="text-2xl font-semibold text-white">
                {experiences.length}
                <span className="text-sm font-normal text-slate-500 ml-1">件</span>
              </p>
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-400/10 p-2.5 text-emerald-300 ring-1 ring-emerald-400/20">
              <Layers size={18} />
            </div>
            <div>
              <p className="text-xs text-slate-400">発見した傾向</p>
              <p className="text-2xl font-semibold text-white">
                {result ? result.discoveries.length : 0}
                <span className="text-sm font-normal text-slate-500 ml-1">件</span>
              </p>
            </div>
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-400/10 p-2.5 text-amber-300 ring-1 ring-amber-400/20">
              <Sparkles size={18} />
            </div>
            <div>
              <p className="text-xs text-slate-400">分析状況</p>
              <p className="text-sm font-medium text-white mt-1.5">
                {result
                  ? `完了 (${result.source === 'mock' ? 'モック' : 'API'})`
                  : experiences.length > 0
                    ? '未分析'
                    : '経験が必要'}
              </p>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Latest discovery */}
        <Card className="p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-4">
            <TrendingUp size={16} className="text-sky-300" />
            <h2 className="text-sm font-medium text-slate-200">最新の発見</h2>
          </div>
          {latestDiscovery ? (
            <>
              <h3 className="font-medium text-white text-sm leading-relaxed">
                {latestDiscovery.title}
              </h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed flex-1">
                {latestDiscovery.description}
              </p>
              <button
                onClick={onGoAnalysis}
                className="mt-4 inline-flex w-fit items-center gap-1.5 text-sm text-sky-300 hover:text-sky-200 transition-colors"
              >
                すべての発見を見る
                <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <p className="text-sm text-slate-500 flex-1">
              まだ分析されていません。経験を登録して分析を実行すると、ここに表示されます。
            </p>
          )}
        </Card>

        {/* Latest idea */}
        <Card className="p-6 flex flex-col">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles size={16} className="text-emerald-300" />
            <h2 className="text-sm font-medium text-slate-200">最新アイデア</h2>
          </div>
          {latestIdea ? (
            <>
              <h3 className="font-medium text-white text-sm leading-relaxed">
                {latestIdea.title}
              </h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed flex-1">
                {latestIdea.summary}
              </p>
              <button
                onClick={onGoIdeas}
                className="mt-4 inline-flex w-fit items-center gap-1.5 text-sm text-emerald-300 hover:text-emerald-200 transition-colors"
              >
                すべてのアイデアを見る
                <ArrowRight size={15} />
              </button>
            </>
          ) : (
            <p className="text-sm text-slate-500 flex-1">
              分析が完了すると、2026年の新しい挑戦のアイデアがここに表示されます。
            </p>
          )}
        </Card>
      </div>

      {/* Categories + CTA */}
      <div className="grid gap-5 lg:grid-cols-2 mt-5">
        <Card className="p-6">
          <h2 className="text-sm font-medium text-slate-200 mb-4">
            経験のカテゴリ分布
          </h2>
          {topCategories.length > 0 ? (
            <div className="space-y-3">
              {topCategories.map(([cat, count]) => (
                <div key={cat} className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs text-slate-400 truncate">
                    {cat}
                  </span>
                  <div className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-500"
                      style={{
                        width: `${(count / experiences.length) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="w-6 text-right text-xs text-slate-500">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              経験を登録すると、ここに分布が表示されます。
            </p>
          )}
        </Card>

        <Card className="p-6 flex flex-col justify-center">
          <h2 className="text-sm font-medium text-slate-200 mb-2">
            はじめての方へ
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed mb-5">
            サンプル経験をワンクリックで投入して、すぐにデモを体験できます。
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={onGoExperience}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-sky-500/20 hover:bg-sky-400 transition-colors"
            >
              <Plus size={16} />
              経験を入力
            </button>
            <button
              onClick={onGoAnalysis}
              className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
            >
              <Search size={16} />
              分析を開始
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}
