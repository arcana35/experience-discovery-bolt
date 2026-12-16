import { useEffect, useState } from 'react';
import type { Experience } from '@/types/analysis';
import useAppData from '@/hooks/useAppData';
import Dashboard from '@/pages/Dashboard';
import ExperienceInputPage from '@/pages/ExperienceInput';
import ExperienceLibrary from '@/pages/ExperienceLibrary';
import Analysis from '@/pages/Analysis';
import ConnectionMap from '@/pages/ConnectionMap';
import IdeaDiscovery from '@/pages/IdeaDiscovery';
import AdaptationComparison from '@/pages/AdaptationComparison';
import Settings from '@/pages/Settings';
import type { RecordMode } from '@/lib/recordModes';
import { isAdaptionAnalysisConfigured } from '@/services/analysisService';
import {
  BookOpen,
  Columns2,
  Home,
  Lightbulb,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  ScatterChart,
  Search,
  Settings as SettingsIcon,
  X,
} from 'lucide-react';

type PageId =
  | 'home'
  | 'record'
  | 'library'
  | 'discoveries'
  | 'map'
  | 'space'
  | 'ideas'
  | 'comparison'
  | 'settings';

type NavItem = {
  id: PageId;
  label: string;
  mobileLabel: string;
  icon: typeof Home;
};

// 主導線は「記録する → 発見する → 意味空間で見る → アイデアを選ぶ」に絞る。
const NAV: NavItem[] = [
  { id: 'home', label: 'ホーム', mobileLabel: 'ホーム', icon: Home },
  { id: 'record', label: '経験を記録', mobileLabel: '記録', icon: PenLine },
  { id: 'discoveries', label: '発見', mobileLabel: '発見', icon: Search },
  { id: 'space', label: '意味空間', mobileLabel: '意味空間', icon: ScatterChart },
  { id: 'ideas', label: 'アイデア', mobileLabel: 'アイデア', icon: Lightbulb },
  { id: 'library', label: '経験一覧', mobileLabel: '一覧', icon: BookOpen },
];

// 関係図・比較・設定は開発／管理寄りとして主導線から外し、下部へ小さく置く。
const SECONDARY_NAV: NavItem[] = [
  { id: 'map', label: 'つながりマップ', mobileLabel: 'マップ', icon: Network },
  { id: 'comparison', label: '改善比較', mobileLabel: '比較', icon: Columns2 },
  { id: 'settings', label: '設定', mobileLabel: '設定', icon: SettingsIcon },
];

const ALL_NAV = [...NAV, ...SECONDARY_NAV];

export default function App() {
  const [page, setPage] = useState<PageId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('eda2026:sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('eda2026:sidebar-collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // 保存できなくても表示切り替え自体は続ける
    }
  }, [sidebarCollapsed]);
  const isCanvasPage = page === 'map' || page === 'space';
  const [editing, setEditing] = useState<Experience | null>(null);
  const [recordMode, setRecordMode] = useState<RecordMode>('free-text');
  const data = useAppData();
  const analysisResult =
    data.analysis.status === 'done' ? data.analysis.result : null;

  const go = (next: PageId) => {
    setPage(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEdit = (experience: Experience) => {
    setEditing(experience);
    go('record');
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => go('home')} className="flex items-center gap-3 px-2 py-1 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-400 text-sm font-bold text-[#081225]">
            26
          </span>
          <span>
            <span className="block text-sm font-semibold leading-tight text-white">2026</span>
            <span className="block text-[11px] leading-tight text-slate-500">Experience Discovery AI</span>
          </span>
        </button>
        <button
          onClick={() => setSidebarCollapsed(true)}
          className="hidden shrink-0 rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white lg:block"
          aria-label="サイドバーを隠す"
          title="サイドバーを隠す"
        >
          <PanelLeftClose size={18} />
        </button>
      </div>

      <nav className="mt-7 space-y-1" aria-label="主な画面">
        {NAV.map((item) => {
          const selected = page === item.id;
          return (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              aria-current={selected ? 'page' : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                selected
                  ? 'bg-sky-400/12 font-medium text-white ring-1 ring-sky-300/30'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <item.icon size={17} className={selected ? 'text-sky-300' : 'text-slate-500'} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <nav className="mt-6 space-y-0.5 border-t border-white/5 pt-4" aria-label="その他の画面">
        {SECONDARY_NAV.map((item) => {
          const selected = page === item.id;
          return (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              aria-current={selected ? 'page' : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-xs transition ${
                selected ? 'bg-white/8 font-medium text-white' : 'text-slate-500 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <item.icon size={14} />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto flex items-center justify-between gap-2 px-2 pt-5 text-[11px] text-slate-500">
        <span>経験 {data.experiences.length}件</span>
        <span className={`rounded-full px-2 py-0.5 ring-1 ${analysisResult?.source === 'api' ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25' : 'bg-amber-400/10 text-amber-200/90 ring-amber-300/20'}`}>
          {analysisResult?.source === 'api' ? 'Adaption' : isAdaptionAnalysisConfigured ? 'Adaption設定済み' : 'デモ分析'}
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#081225] text-slate-200 antialiased">
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden w-72 border-r border-white/5 bg-[#0a1428] px-4 py-5 transition-transform duration-300 lg:block ${
          sidebarCollapsed ? '-translate-x-full' : 'translate-x-0'
        }`}
        aria-hidden={sidebarCollapsed}
      >
        {sidebar}
      </aside>
      {sidebarCollapsed && (
        <button
          onClick={() => setSidebarCollapsed(false)}
          className="fixed left-4 top-4 z-50 hidden items-center gap-2 rounded-xl border border-white/10 bg-[#0d1730] px-3 py-2 text-sm text-slate-200 shadow-lg shadow-black/30 transition hover:bg-[#12203a] lg:flex"
          aria-label="サイドバーを表示する"
          title="サイドバーを表示する"
        >
          <PanelLeftOpen size={17} />
          メニュー
        </button>
      )}

      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#081225]/90 backdrop-blur-lg lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <button onClick={() => go('home')} className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-400 text-xs font-bold text-[#081225]">26</span>
            <span className="text-sm font-semibold text-white">{ALL_NAV.find((item) => item.id === page)?.label}</span>
          </button>
          <button
            onClick={() => setMobileMenuOpen((value) => !value)}
            className="rounded-lg p-2 text-slate-300 hover:bg-white/5"
            aria-label={mobileMenuOpen ? 'メニューを閉じる' : 'メニューを開く'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {mobileMenuOpen && (
          <div className="max-h-[calc(100vh-3.5rem)] overflow-y-auto border-t border-white/5 px-4 py-4">
            {sidebar}
          </div>
        )}
      </header>

      <div className={`relative transition-[padding] duration-300 ${sidebarCollapsed ? 'lg:pl-0' : 'lg:pl-72'}`}>
        <main
          className={`mx-auto w-full px-4 pb-24 sm:px-6 lg:pb-10 ${
            isCanvasPage
              ? `max-w-none py-4 sm:py-5 lg:px-6 ${sidebarCollapsed ? 'lg:pt-16' : ''}`
              : `max-w-[1500px] py-6 sm:py-8 lg:px-10 ${sidebarCollapsed ? 'lg:pt-16' : ''}`
          }`}
        >
          {data.storageError && (
            <p className="mb-5 rounded-2xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-100">
              {data.storageError}
            </p>
          )}

          {page === 'home' && (
            <Dashboard
              experiences={data.experiences}
              result={analysisResult}
              analyzedCount={data.analyzedExperienceIds.size}
              staleExperienceCount={data.staleExperienceCount}
              onAdd={data.addExperience}
              onLoadSamples={data.loadSamples}
              onLoadSamplesAndAnalyze={data.loadSamplesAndAnalyze}
              onGoExperience={(mode) => {
                if (mode) setRecordMode(mode);
                setEditing(null);
                go('record');
              }}
              onGoLibrary={() => go('library')}
              onGoAnalysis={() => go('discoveries')}
              onGoIdeas={() => go('ideas')}
            />
          )}
          {page === 'record' && (
            <ExperienceInputPage
              experiences={data.experiences}
              editing={editing}
              initialMode={recordMode}
              onAdd={data.addExperience}
              onUpdate={data.updateExperience}
              onLoadSamples={data.loadSamples}
              onDoneEditing={() => setEditing(null)}
              onNext={() => go('discoveries')}
              onGoLibrary={() => go('library')}
            />
          )}
          {page === 'library' && (
            <ExperienceLibrary
              experiences={data.experiences}
              analyzedIds={data.analyzedExperienceIds}
              onEdit={startEdit}
              onDelete={data.deleteExperience}
              onGoInput={() => go('record')}
            />
          )}
          {page === 'discoveries' && (
            <Analysis
              experiences={data.experiences}
              analysis={data.analysis}
              feedback={data.discoveryFeedback}
              staleExperienceCount={data.staleExperienceCount}
              onRun={() => void data.runAnalysis()}
              onCancel={data.cancelAnalysis}
              onFeedback={data.setFeedback}
              onGoIdeas={() => go('ideas')}
              onGoExperience={() => go('record')}
              onLoadSamples={data.loadSamples}
              onLoadSamplesAndAnalyze={data.loadSamplesAndAnalyze}
            />
          )}
          {(page === 'map' || page === 'space') && (
            <ConnectionMap
              mode={page === 'space' ? 'space' : 'map'}
              experiences={data.experiences}
              result={analysisResult}
              onGoAnalysis={() => go('discoveries')}
              onGoMap={() => go('map')}
              onGoSpace={() => go('space')}
            />
          )}
          {page === 'ideas' && (
            <IdeaDiscovery
              experiences={data.experiences}
              result={analysisResult}
              ideaStates={data.ideaStates}
              ideaFeedback={data.ideaFeedback}
              preferenceProfile={data.ideaPreferenceProfile}
              onSetIdeaState={data.setIdeaState}
              onSetIdeaFeedback={data.setIdeaFeedback}
              onRegenerate={data.regenerateIdeas}
              regenerating={data.analysis.status === 'loading'}
              onGoAnalysis={() => go('discoveries')}
            />
          )}
          {page === 'comparison' && (
            <AdaptationComparison comparison={data.comparison} />
          )}
          {page === 'settings' && (
            <Settings
              experienceCount={data.experiences.length}
              onLoadSamples={data.loadSamples}
              onClearData={data.clearData}
            />
          )}
        </main>

        <footer className={`relative hidden border-t border-white/5 py-6 text-center ${isCanvasPage ? '' : 'lg:block'}`}>
          <p className="text-xs text-slate-600">{analysisResult?.source === 'api' ? '2026 — Experience Discovery AI' : '2026 — Experience Discovery AI'}</p>
        </footer>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-white/10 bg-[#081225]/95 px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-lg lg:hidden" aria-label="スマートフォン用ナビ">
        {NAV.map((item) => (
          <button
            key={item.id}
            onClick={() => go(item.id)}
            aria-current={page === item.id ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] transition ${page === item.id ? 'bg-sky-400/15 text-sky-100' : 'text-slate-500'}`}
          >
            <item.icon size={17} />
            {item.mobileLabel}
          </button>
        ))}
      </nav>
    </div>
  );
}
