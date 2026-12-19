import { useEffect, useRef, useState } from 'react';
import type { Experience } from '@/types/analysis';
import useAppData from '@/hooks/useAppData';
import Dashboard from '@/pages/Dashboard';
import ExperienceInputPage from '@/pages/ExperienceInput';
import ExperienceLibrary from '@/pages/ExperienceLibrary';
import Analysis from '@/pages/Analysis';
import ConnectionMap from '@/pages/ConnectionMap';
import IdeaDiscovery from '@/pages/IdeaDiscovery';
import IdeaLink from '@/pages/IdeaLink';
import AdaptationComparison from '@/pages/AdaptationComparison';
import Settings from '@/pages/Settings';
import OfflineBanner from '@/components/OfflineBanner';
import type { RecordMode } from '@/lib/recordModes';
import { experienceTitle } from '@/lib/experienceUtils';
import type { DeletedExperience } from '@/lib/experienceUndo';
import { isAdaptionAnalysisConfigured } from '@/services/analysisService';
import {
  ANALYSIS_FALLBACK_LABEL,
  ANALYSIS_FALLBACK_NOTICE,
} from '@/lib/analysisFallback';
import { countSemanticSpacePoints } from '@/lib/demoReadiness';
import {
  hashForPage,
  isCanonicalPageHash,
  isInPageAnchorHash,
  pageFromHash,
  type PageId,
} from '@/lib/pageHash';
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
  Undo2,
  X,
} from 'lucide-react';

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
  { id: 'idea-link', label: 'アイデアのつながり', mobileLabel: 'つながり', icon: Network },
  { id: 'comparison', label: '改善比較', mobileLabel: '比較', icon: Columns2 },
  { id: 'settings', label: '設定', mobileLabel: '設定', icon: SettingsIcon },
];

const ALL_NAV = [...NAV, ...SECONDARY_NAV];

/**
 * ハッシュだけを書き換える。pushState/replaceState は hashchange を
 * 発火しないため、画面内ナビゲーション（go）でfocus移動やスクロールが
 * 二重に走らない。使えない環境では通常のハッシュ代入へ戻す
 * （その場合のhashchangeは、同じページなら下のハンドラが無視する）。
 */
function writeHash(hash: string, mode: 'push' | 'replace'): void {
  try {
    if (mode === 'push') {
      window.history.pushState(null, '', hash);
    } else {
      window.history.replaceState(null, '', hash);
    }
  } catch {
    if (mode === 'push') window.location.hash = hash;
  }
}

export default function App() {
  // 初期表示はURLハッシュから決める（#space 等で再読み込み・共有しても
  // その画面へ戻る。不正なハッシュはホーム）。
  const [page, setPage] = useState<PageId>(() =>
    pageFromHash(window.location.hash),
  );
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
  const [librarySelectedId, setLibrarySelectedId] = useState<string | null>(null);
  const [recordMode, setRecordMode] = useState<RecordMode>('free-text');
  const mainRef = useRef<HTMLElement>(null);
  const data = useAppData();
  // 削除直後だけ「元に戻す」を出す。経験一覧を離れても戻せるよう
  // トーストは画面共通に置き、8秒で削除を確定する。読んでいる間
  // （hover / focus中）は期限を止め、離れたら改めて数え直す。
  const pendingDeleted = data.pendingDeletedExperience;
  const [undoPausedFor, setUndoPausedFor] =
    useState<DeletedExperience | null>(null);
  const undoPaused = pendingDeleted !== null && undoPausedFor === pendingDeleted;
  useEffect(() => {
    if (!pendingDeleted || undoPaused) return;
    const timer = window.setTimeout(data.dismissDeletedExperience, 8000);
    return () => window.clearTimeout(timer);
  }, [data.dismissDeletedExperience, pendingDeleted, undoPaused]);
  // 再分析中は前回結果を出す（各画面で「前回」と明示する）。
  // 設定のデモ準備だけは、完了していない結果を準備完了と誤認しないよう
  // 完了済み結果だけで判定する。
  const analysisResult = data.displayAnalysisResult;
  const completedAnalysisResult =
    data.analysis.status === 'done' ? data.analysis.result : null;
  const semanticPointCount = countSemanticSpacePoints(
    data.experiences,
    completedAnalysisResult,
  );

  const go = (next: PageId) => {
    // 現在ページをハッシュへ残し、戻る／進むと再読み込みで復帰できるようにする。
    // 既にそのページのハッシュなら履歴を増やさない（同じ画面の再クリック等）。
    const hash = hashForPage(next);
    if (window.location.hash !== hash) writeHash(hash, 'push');
    setPage(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
  };

  // 初期ハッシュが空・不正なら、正規形（#home 等）へ履歴を増やさずそろえる。
  // 設定画面内のアンカーだけは、再読み込みで設定画面へ戻れるため残す。
  useEffect(() => {
    const hash = window.location.hash;
    if (hash !== '#settings-backup' && !isCanonicalPageHash(hash)) {
      writeHash(hashForPage(pageFromHash(hash)), 'replace');
    }
  }, []);

  // 戻る／進む・URLの手入力によるハッシュ変更へ追随する。
  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash;
      // ページ内アンカーは基本的にページ遷移ではない。スクロールとfocusは
      // ブラウザ既定の動きに任せ、表示ページを変えない。
      if (isInPageAnchorHash(hash)) {
        if (hash === '#settings-backup' && page !== 'settings') {
          // 設定画面から他画面へ移った後に「戻る」でアンカーへ戻った場合だけ、
          // URLと表示がずれないよう設定画面へ戻してアンカー位置へ寄せる。
          setPage('settings');
          setMobileMenuOpen(false);
          window.requestAnimationFrame(() =>
            document
              .getElementById('settings-backup')
              ?.scrollIntoView({ block: 'start' }),
          );
        } else if (hash === '#main-content') {
          // 本文アンカーのまま再読み込みするとホームへ落ちるため、
          // 現在ページのハッシュへそろえる（focus・スクロールは既定のまま）。
          writeHash(hashForPage(page), 'replace');
        }
        return;
      }
      const next = pageFromHash(hash);
      // 空・不正なハッシュはホームとして、正規形へそろえる。
      if (!isCanonicalPageHash(hash)) writeHash(hashForPage(next), 'replace');
      // 同じページへの変更（#settings-backup から #settings へ戻る等）では
      // focusやスクロール位置を奪わない。
      if (next === page) return;
      setPage(next);
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0 });
      window.requestAnimationFrame(() =>
        mainRef.current?.focus({ preventScroll: true }),
      );
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [page]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const startEdit = (experience: Experience) => {
    setEditing(experience);
    go('record');
  };

  // 根拠リンク・意味空間の点から、経験一覧の詳細を開く共通導線。
  const openExperience = (experienceId: string) => {
    setLibrarySelectedId(experienceId);
    go('library');
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => go('home')} className="flex items-center gap-3 px-2 py-1 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--nova-accent)] text-sm font-bold text-[var(--nova-bg)] shadow-[var(--nova-shadow)]">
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
                  ? 'bg-white/[0.07] font-medium text-white shadow-[inset_2px_0_0_var(--nova-accent)]'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <item.icon size={17} className={selected ? 'text-[var(--nova-accent)]' : 'text-slate-500'} />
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
                selected ? 'bg-white/10 font-medium text-white' : 'text-slate-500 hover:bg-white/5 hover:text-slate-200'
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
        <span
          className={`rounded-full px-2 py-0.5 ring-1 ${data.analysis.status === 'loading' ? 'bg-sky-400/10 text-sky-200 ring-sky-300/25' : analysisResult?.source === 'api' ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25' : 'bg-amber-400/10 text-amber-200/90 ring-amber-300/20'}`}
          title={data.analysis.status !== 'loading' && analysisResult?.fallbackReason ? ANALYSIS_FALLBACK_NOTICE[analysisResult.fallbackReason] : undefined}
        >
          {data.analysis.status === 'loading'
            ? data.showingPreviousResult ? '再分析中・前回結果' : '分析中'
            : analysisResult?.source === 'api'
              ? 'Adaption'
              : analysisResult?.fallbackReason
                ? `デモ分析・${ANALYSIS_FALLBACK_LABEL[analysisResult.fallbackReason]}`
                : isAdaptionAnalysisConfigured ? 'Adaption設定済み' : 'デモ分析'}
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--nova-bg)] text-slate-200 antialiased">
      {/* ハッシュは現在ページの保持に使うため、本文への移動では書き換えず
          focusだけを移す（再読み込みしても同じ画面へ戻れる）。 */}
      <a
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:bg-sky-500 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        本文へ移動
      </a>
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden w-72 border-r border-[var(--nova-border)] bg-[var(--nova-surface)] px-4 py-6 transition-transform duration-300 lg:block ${
          sidebarCollapsed ? 'invisible -translate-x-full' : 'visible translate-x-0'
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

      <header className="sticky top-0 z-40 border-b border-[var(--nova-border)] bg-[color:var(--nova-bg)]/90 backdrop-blur-xl lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <button onClick={() => go('home')} className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--nova-accent)] text-xs font-bold text-[var(--nova-bg)]">26</span>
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
          id="main-content"
          ref={mainRef}
          tabIndex={-1}
          aria-label={ALL_NAV.find((item) => item.id === page)?.label}
          className={`mx-auto w-full px-4 pb-24 focus:outline-none sm:px-6 lg:pb-10 ${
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
              analysisLoading={data.analysis.status === 'loading'}
              showingPreviousResult={data.showingPreviousResult}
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
              onGoSpace={() => go('space')}
            />
          )}
          {page === 'record' && (
            <ExperienceInputPage
              experiences={data.experiences}
              questionContext={{
                discoveries: analysisResult?.discoveries,
                discoveryFeedback: data.discoveryFeedback,
                ideaFeedback: data.ideaFeedback,
              }}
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
              initialSelectedId={librarySelectedId}
              onInitialSelectedConsumed={() => setLibrarySelectedId(null)}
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
              onGoSpace={() => go('space')}
              onGoIdeas={() => go('ideas')}
              onGoExperience={() => go('record')}
              onSelectEvidence={openExperience}
              onLoadSamples={data.loadSamples}
              onLoadSamplesAndAnalyze={data.loadSamplesAndAnalyze}
            />
          )}
          {(page === 'map' || page === 'space') && (
            <ConnectionMap
              mode={page === 'space' ? 'space' : 'map'}
              experiences={data.experiences}
              result={analysisResult}
              staleExperienceCount={data.staleExperienceCount}
              showingPreviousResult={data.showingPreviousResult}
              onGoAnalysis={() => go('discoveries')}
              onGoMap={() => go('map')}
              onGoSpace={() => go('space')}
              onOpenExperience={openExperience}
            />
          )}
          {page === 'ideas' && (
            <IdeaDiscovery
              experiences={data.experiences}
              result={analysisResult}
              ideaStates={data.ideaStates}
              ideaFeedback={data.ideaFeedback}
              ideaExpansions={data.ideaExpansions}
              preferenceProfile={data.ideaPreferenceProfile}
              onSetIdeaState={data.setIdeaState}
              onSetIdeaFeedback={data.setIdeaFeedback}
              onExpandIdea={data.expandIdea}
              onRemoveExpansion={data.removeIdeaExpansion}
              onRegenerate={data.regenerateIdeas}
              regenerating={data.analysis.status === 'loading'}
              onGoAnalysis={() => go('discoveries')}
              onSelectEvidence={openExperience}
            />
          )}
          {page === 'idea-link' && <IdeaLink onGoIdeas={() => go('ideas')} />}
          {page === 'comparison' && (
            <AdaptationComparison comparison={data.comparison} />
          )}
          {page === 'settings' && (
            <Settings
              experienceCount={data.experiences.length}
              analysisStatus={data.analysis.status}
              analysisResult={completedAnalysisResult}
              staleExperienceCount={data.staleExperienceCount}
              semanticPointCount={semanticPointCount}
              onGoAnalysis={() => go('discoveries')}
              onLoadSamples={data.loadSamples}
              onExportData={data.exportData}
              onImportData={data.importData}
              onClearData={data.clearData}
            />
          )}
        </main>

        <footer className={`relative hidden border-t border-white/5 py-6 text-center ${isCanvasPage ? '' : 'lg:block'}`}>
          <p className="text-xs text-slate-600">{analysisResult?.source === 'api' ? '2026 — Experience Discovery AI' : '2026 — Experience Discovery AI'}</p>
        </footer>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-[var(--nova-border)] bg-[color:var(--nova-bg)]/95 px-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-lg lg:hidden" aria-label="スマートフォン用ナビ">
        {NAV.map((item) => (
          <button
            key={item.id}
            onClick={() => go(item.id)}
            aria-current={page === item.id ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] transition ${page === item.id ? 'bg-white/[0.07] text-white' : 'text-slate-500'}`}
          >
            <item.icon size={17} />
            {item.mobileLabel}
          </button>
        ))}
      </nav>

      {pendingDeleted && (
        <div
          role="status"
          aria-live="polite"
          onMouseEnter={() => setUndoPausedFor(pendingDeleted)}
          onMouseLeave={() => setUndoPausedFor(null)}
          onFocus={() => setUndoPausedFor(pendingDeleted)}
          onBlur={() => setUndoPausedFor(null)}
          className="fixed bottom-24 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/10 bg-[#101827] px-4 py-3 shadow-2xl shadow-black/50 lg:bottom-6"
        >
          <p className="min-w-0 flex-1 truncate text-sm text-slate-200">
            「{experienceTitle(pendingDeleted.experience)}」を削除しました
          </p>
          <button
            onClick={() => data.undoDeleteExperience()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-2 text-sm font-medium text-white hover:bg-sky-400"
          >
            <Undo2 size={15} /> 元に戻す
          </button>
          <button
            onClick={data.dismissDeletedExperience}
            aria-label="閉じる（削除を確定する）"
            className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* オフライン時だけ表示される（通常時は描画なし） */}
      <OfflineBanner />
    </div>
  );
}
