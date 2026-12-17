import { useEffect, useState } from 'react';
import type { AnalysisResult, Experience, ExperiencePhoto } from '@/types/analysis';
import type { ExperienceInput } from '@/hooks/useAppData';
import PhotoPicker from '@/components/PhotoPicker';
import { RECORD_MODES, type RecordMode } from '@/lib/recordModes';
import { experienceTitle, formatDate } from '@/lib/experienceUtils';
import {
  clearInputDraft,
  loadInputDrafts,
  saveInputDraft,
} from '@/services/experienceStorage';
import { ArrowRight, Lightbulb, Save, Search, Sparkles } from 'lucide-react';

interface DashboardProps {
  experiences: Experience[];
  result: AnalysisResult | null;
  analyzedCount: number;
  staleExperienceCount: number;
  analysisLoading: boolean;
  showingPreviousResult: boolean;
  onAdd: (input: ExperienceInput) => boolean;
  onLoadSamples: () => boolean;
  onLoadSamplesAndAnalyze: () => Promise<boolean>;
  onGoExperience: (mode?: RecordMode) => void;
  onGoLibrary: () => void;
  onGoAnalysis: () => void;
  onGoIdeas: () => void;
}

export default function Dashboard(props: DashboardProps) {
  const { experiences, result } = props;
  // 本文だけ下書きとして残す。写真dataUrlは残さないため、再読み込み後は選び直す
  const [body, setBody] = useState(() => loadInputDrafts().quick?.body ?? '');
  const [photo, setPhoto] = useState<ExperiencePhoto | undefined>();
  const [message, setMessage] = useState('');
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    saveInputDraft('quick', { body });
  }, [body]);
  const recent = [...experiences]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3);
  const hasSamples = experiences.some((experience) => experience.id.startsWith('sample-'));
  const latestDiscovery = result?.discoveries[0];
  const latestIdea = result?.ideas[0];

  const saveQuick = () => {
    if (!body.trim() && !photo) {
      setJustSaved(false);
      setMessage('一文か写真を入れてください。');
      return;
    }
    const saved = props.onAdd({
      title: body.trim().slice(0, 36) || photo?.description?.trim().slice(0, 36) || '写真の記録',
      body: body.trim(),
      categories: [],
      photo,
      answers: {},
      ratings: {},
      sourceType: photo ? (body.trim() ? 'mixed' : 'photo') : 'text',
    });
    if (!saved) {
      setJustSaved(false);
      setMessage('保存容量が足りませんでした。');
      return;
    }
    setBody('');
    setPhoto(undefined);
    clearInputDraft('quick');
    setJustSaved(true);
    setMessage('保存しました。');
  };

  return (
    <div className="mx-auto max-w-5xl">
      <section className="nova-hero px-5 py-8 sm:px-9 sm:py-10">
        <p className="nova-eyebrow">2026 = 45² + 1</p>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
          経験から、つながりを見つける。
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          経験を置く。つながりが見える。
        </p>

        <div className="nova-card mt-8 p-4 sm:p-5">
          <label htmlFor="quick-experience" className="text-sm font-medium text-white">
            どんな経験があった？
          </label>
          <textarea
            id="quick-experience"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') saveQuick();
            }}
            rows={3}
            placeholder="短い一文で大丈夫です。"
            className="nova-input mt-3 min-h-24 w-full resize-y px-4 py-3 text-base leading-relaxed"
          />
          <div className="mt-3">
            <PhotoPicker photo={photo} onChange={setPhoto} compact />
          </div>
          {message && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300" aria-live="polite">
              {message}
              {justSaved && (
                <button onClick={props.onGoAnalysis} className="font-medium text-sky-300 underline underline-offset-4 hover:text-sky-200">
                  発見へ進む
                </button>
              )}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              onClick={saveQuick}
              className="nova-btn-primary"
            >
              <Save size={16} /> 保存する
            </button>
            <div className="flex flex-wrap gap-1.5" aria-label="入力方式を選んで記録">
              {RECORD_MODES.map((item) => (
                <button
                  key={item.id}
                  onClick={() => props.onGoExperience(item.id)}
                  className="nova-chip"
                >
                  <item.icon size={13} className="text-[var(--nova-accent)]" />
                  {item.label}
                </button>
              ))}
            </div>
            <button
              disabled={props.analysisLoading}
              onClick={() => {
                if (
                  experiences.length > 0 &&
                  !hasSamples &&
                  !window.confirm('サンプル6件を今の経験に追加して分析します。既存の経験は消えません。続けますか？')
                ) {
                  return;
                }
                props.onGoAnalysis();
                void props.onLoadSamplesAndAnalyze().then((ok) => {
                  if (!ok) setMessage('保存容量が足りませんでした。');
                });
              }}
              className={`${experiences.length === 0
                ? 'nova-btn-secondary ml-auto'
                : 'ml-auto inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-white'} disabled:cursor-not-allowed disabled:opacity-40`}
              title={props.analysisLoading ? '分析中です。完了してから試してください' : '初回分析ではEmbeddingモデル（約135MB）の取得があります'}
            >
              <Sparkles size={13} /> {props.analysisLoading ? '分析しています…' : 'サンプルで分析まで試す'}
            </button>
          </div>
        </div>

        <p className="mt-4 text-xs text-slate-500">
          経験 {experiences.length}件
          {result && ` ・ 発見 ${result.discoveries.length}件 ・ アイデア ${result.ideas.length}件`}
          {props.showingPreviousResult && ' ・ 再分析中（前回の結果を表示中）'}
          {props.analysisLoading && !props.showingPreviousResult && ' ・ 分析中'}
          {result && props.staleExperienceCount > 0 && (
            <>
              {' ・ '}
              <button onClick={props.onGoAnalysis} className="font-medium text-amber-200 underline underline-offset-4 hover:text-amber-100">
                未反映の変更{props.staleExperienceCount}件
              </button>
            </>
          )}
        </p>
      </section>

      <section className="mt-5 grid gap-4 lg:grid-cols-2">
        <article className="nova-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-white">最近の経験</h2>
            <button onClick={props.onGoLibrary} className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-sky-200">
              一覧 <ArrowRight size={13} />
            </button>
          </div>
          {recent.length ? (
            <ul className="mt-3 divide-y divide-white/5">
              {recent.map((experience) => (
                <li key={experience.id}>
                  <button onClick={props.onGoLibrary} className="flex w-full items-baseline justify-between gap-3 py-2.5 text-left">
                    <span className="line-clamp-1 text-sm text-slate-200">{experienceTitle(experience)}</span>
                    <span className="shrink-0 text-[11px] text-slate-500">{formatDate(experience.date)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-500">まだありません。</p>
          )}
        </article>

        <div className="grid gap-4">
          <article className="nova-card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-medium text-white">
              <Search size={15} className="text-[var(--nova-accent)]" /> 発見
            </h2>
            {/* タイトル・本文ごと押せるようにし、小さな文字リンクだけを導線にしない */}
            <button
              onClick={props.onGoAnalysis}
              className="group mt-2.5 block w-full cursor-pointer rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
            >
              {latestDiscovery ? (
                <>
                  <span className="line-clamp-2 text-sm font-medium leading-relaxed text-white group-hover:text-cyan-100">{latestDiscovery.title}</span>
                  <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-400">{latestDiscovery.description}</span>
                </>
              ) : (
                <span className="block text-sm text-slate-500">分析すると、ここに現れます。</span>
              )}
              <span className="mt-3 inline-flex items-center gap-1 text-xs text-cyan-200 group-hover:text-cyan-100">
                発見を見る <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
              </span>
            </button>
          </article>

          <article className="nova-card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-medium text-white">
              <Lightbulb size={15} className="text-[var(--nova-accent)]" /> アイデア
            </h2>
            <button
              onClick={props.onGoIdeas}
              className="group mt-2.5 block w-full cursor-pointer rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            >
              {latestIdea ? (
                <>
                  <span className="line-clamp-2 text-sm font-medium leading-relaxed text-white group-hover:text-amber-100">{latestIdea.title}</span>
                  <span className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-400">{latestIdea.firstStep}</span>
                </>
              ) : (
                <span className="block text-sm text-slate-500">分析後に提案されます。</span>
              )}
              <span className="mt-3 inline-flex items-center gap-1 text-xs text-amber-200 group-hover:text-amber-100">
                アイデアを見る <ArrowRight size={13} className="transition group-hover:translate-x-0.5" />
              </span>
            </button>
          </article>
        </div>
      </section>
    </div>
  );
}
