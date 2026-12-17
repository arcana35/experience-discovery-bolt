import { useEffect, useState } from 'react';
import type { AnalysisResult, Experience, ExperiencePhoto } from '@/types/analysis';
import type { ExperienceInput } from '@/hooks/useAppData';
import PhotoPicker from '@/components/PhotoPicker';
import FlowSteps from '@/components/FlowSteps';
import { RECORD_MODES, type RecordMode } from '@/lib/recordModes';
import {
  clearInputDraft,
  loadInputDrafts,
  saveInputDraft,
} from '@/services/experienceStorage';
import { Save, Sparkles } from 'lucide-react';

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
  onGoSpace: () => void;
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
  const hasSamples = experiences.some((experience) => experience.id.startsWith('sample-'));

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
    <div className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-4xl flex-col justify-center py-10 sm:py-16">
      <section aria-labelledby="home-heading">
        <p className="nova-eyebrow">2026 = 45² + 1</p>
        <h1
          id="home-heading"
          className="mt-5 max-w-3xl text-[2.65rem] font-semibold leading-[1.12] tracking-[-0.04em] text-white sm:text-6xl lg:text-7xl"
        >
          経験から、
          <br />
          つながりを見つける。
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
          一文を残すだけ。経験同士のつながりを根拠付きで見つけ、
          アイデアをx²+1（広げて、明日できる一歩）までつなげます。
        </p>

        <div className="mt-10 sm:mt-12">
          <label htmlFor="quick-experience" className="sr-only">
            どんな経験があった？
          </label>
          <textarea
            id="quick-experience"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') saveQuick();
            }}
            rows={4}
            placeholder="今日あったことを、一文だけ。"
            className="nova-input min-h-36 w-full resize-y px-5 py-5 text-lg leading-relaxed sm:min-h-40 sm:px-6"
          />

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={saveQuick}
              className="nova-btn-primary min-h-11 px-5"
              title="Ctrl+Enter（MacはCmd+Enter）でも保存できます"
              aria-keyshortcuts="Control+Enter Meta+Enter"
            >
              <Save size={16} /> 保存する
            </button>
            <PhotoPicker photo={photo} onChange={setPhoto} compact />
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
              className={
                experiences.length === 0
                  ? 'ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-sky-400/10 px-4 text-sm font-medium text-sky-100 ring-1 ring-sky-300/30 transition hover:bg-sky-400/20 disabled:cursor-not-allowed disabled:opacity-40'
                  : 'ml-auto inline-flex min-h-11 items-center gap-1.5 text-sm text-slate-400 transition hover:text-white disabled:cursor-not-allowed disabled:opacity-40'
              }
              title={props.analysisLoading ? '分析中です。完了してから試してください' : '初回分析ではEmbeddingモデル（約135MB）の取得があります'}
            >
              <Sparkles size={14} />
              {props.analysisLoading
                ? '分析しています…'
                : experiences.length === 0
                  ? 'サンプル6件で1分デモ'
                  : 'サンプルで試す'}
            </button>
          </div>

          {message && (
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-300" aria-live="polite">
              {message}
              {justSaved && (
                <button
                  onClick={props.onGoAnalysis}
                  className="font-medium text-sky-300 underline underline-offset-4 hover:text-sky-200"
                >
                  発見へ進む
                </button>
              )}
            </p>
          )}

          <FlowSteps
            current="record"
            onDiscovery={props.onGoAnalysis}
            onSpace={props.onGoSpace}
            onIdea={props.onGoIdeas}
            className="mt-8"
          />

          <div className="mt-5 flex flex-wrap gap-2" aria-label="入力方式を選んで記録">
            {RECORD_MODES.map((item) => (
              <button key={item.id} onClick={() => props.onGoExperience(item.id)} className="nova-chip min-h-9">
                <item.icon size={13} className="text-[var(--nova-accent)]" />
                {item.label}
              </button>
            ))}
          </div>

          {(experiences.length > 0 || result || props.analysisLoading) && (
            <p className="mt-10 text-xs text-slate-500">
              経験 {experiences.length}件
              {result && ` ・ 発見 ${result.discoveries.length}件 ・ アイデア ${result.ideas.length}件`}
              {props.showingPreviousResult && ' ・ 再分析中'}
              {props.analysisLoading && !props.showingPreviousResult && ' ・ 分析中'}
              {result && props.staleExperienceCount > 0 && (
                <>
                  {' ・ '}
                  <button
                    onClick={props.onGoAnalysis}
                    className="font-medium text-amber-200 underline underline-offset-4 hover:text-amber-100"
                  >
                    未反映の変更{props.staleExperienceCount}件
                  </button>
                </>
              )}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
