import { useState } from 'react';
import useAppData from '@/hooks/useAppData';
import Dashboard from '@/pages/Dashboard';
import ExperienceInputPage from '@/pages/ExperienceInput';
import Analysis from '@/pages/Analysis';
import ConnectionMap from '@/pages/ConnectionMap';
import IdeaDiscovery from '@/pages/IdeaDiscovery';
import AdaptationComparison from '@/pages/AdaptationComparison';
import {
  LayoutDashboard,
  BookOpen,
  Search,
  Network,
  Lightbulb,
  Columns2,
} from 'lucide-react';

type PageId =
  | 'dashboard'
  | 'experience'
  | 'analysis'
  | 'map'
  | 'ideas'
  | 'comparison';

const NAV: Array<{
  id: PageId;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Home', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'experience', label: 'Experience Input', shortLabel: '入力', icon: BookOpen },
  { id: 'analysis', label: 'Analysis', shortLabel: '分析', icon: Search },
  { id: 'map', label: 'Connection Map', shortLabel: 'マップ', icon: Network },
  { id: 'ideas', label: 'Idea Discovery', shortLabel: 'アイデア', icon: Lightbulb },
  { id: 'comparison', label: 'Adaptation Comparison', shortLabel: '比較', icon: Columns2 },
];

export default function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const data = useAppData();
  const analysisResult =
    data.analysis.status === 'done' ? data.analysis.result : null;

  return (
    <div className="min-h-screen bg-[#0a1020] text-slate-200 antialiased">
      {/* Background */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute top-0 left-1/4 h-96 w-96 rounded-full bg-sky-500/[0.07] blur-3xl" />
        <div className="absolute bottom-0 right-1/4 h-96 w-96 rounded-full bg-cyan-400/[0.05] blur-3xl" />
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#0a1020]/85 backdrop-blur-lg">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-14 items-center justify-between">
            <button
              onClick={() => setPage('dashboard')}
              className="flex items-center gap-2.5"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-cyan-500 text-sm font-bold text-[#0a1020]">
                26
              </span>
              <span className="text-sm font-semibold tracking-tight text-white">
                Experience Discovery AI
              </span>
            </button>
            {/* Desktop nav */}
            <nav className="hidden md:flex items-center gap-1">
              {NAV.map((n) => (
                <button
                  key={n.id}
                  onClick={() => setPage(n.id)}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors ${
                    page === n.id
                      ? 'bg-sky-400/10 text-sky-300 ring-1 ring-sky-400/20'
                      : 'text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <n.icon size={15} />
                  {n.label}
                </button>
              ))}
            </nav>
          </div>
          {/* Mobile nav */}
          <nav className="flex md:hidden gap-1 overflow-x-auto pb-2 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {NAV.map((n) => (
              <button
                key={n.id}
                onClick={() => setPage(n.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs transition-colors ${
                  page === n.id
                    ? 'bg-sky-400/10 text-sky-300 ring-1 ring-sky-400/20'
                    : 'text-slate-400 hover:bg-white/5 hover:text-white'
                }`}
              >
                <n.icon size={13} />
                {n.shortLabel}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Main */}
      <main className="relative mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10">
        {page === 'dashboard' && (
          <Dashboard
            experiences={data.experiences}
            result={analysisResult}
            onGoExperience={() => setPage('experience')}
            onGoAnalysis={() => setPage('analysis')}
            onGoIdeas={() => setPage('ideas')}
          />
        )}
        {page === 'experience' && (
          <ExperienceInputPage
            experiences={data.experiences}
            onAdd={data.addExperience}
            onUpdate={data.updateExperience}
            onDelete={data.deleteExperience}
            onLoadSamples={data.loadSamples}
            onNext={() => setPage('analysis')}
          />
        )}
        {page === 'analysis' && (
          <Analysis
            experiences={data.experiences}
            analysis={data.analysis}
            onRun={data.runAnalysis}
            onGoIdeas={() => setPage('ideas')}
            onGoExperience={() => setPage('experience')}
          />
        )}
        {page === 'map' && (
          <ConnectionMap
            experiences={data.experiences}
            result={analysisResult}
          />
        )}
        {page === 'ideas' && (
          <IdeaDiscovery
            experiences={data.experiences}
            result={analysisResult}
            onGoAnalysis={() => setPage('analysis')}
          />
        )}
        {page === 'comparison' && (
          <AdaptationComparison comparison={data.comparison} />
        )}
      </main>

      <footer className="relative border-t border-white/5 py-6 text-center">
        <p className="text-xs text-slate-600">
          2026 — Experience Discovery AI (Hackathon Prototype)
        </p>
      </footer>
    </div>
  );
}
