import { useEffect, useRef, useState } from 'react';
import type { Experience } from '@/types/analysis';
import type { ExperienceInput as ExperienceInputData } from '@/hooks/useAppData';
import PageHeader from '@/components/PageHeader';
import ExperienceForm from '@/components/ExperienceForm';
import InputModes from '@/components/InputModes';
import { RECORD_MODES, type RecordMode } from '@/lib/recordModes';
import type { QuestionContext } from '@/lib/inputQuestions';
import { ArrowRight, BookOpen, Sparkles } from 'lucide-react';

interface Props {
  experiences: Experience[];
  questionContext?: QuestionContext;
  editing: Experience | null;
  initialMode?: RecordMode;
  onAdd: (input: ExperienceInputData) => boolean;
  onUpdate: (id: string, input: ExperienceInputData) => boolean;
  onLoadSamples: () => boolean;
  onDoneEditing: () => void;
  onNext: () => void;
  onGoLibrary: () => void;
}

export default function ExperienceInput(props: Props) {
  const [message, setMessage] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [mode, setMode] = useState<RecordMode>(props.initialMode ?? 'free-text');
  const inputRef = useRef<HTMLDivElement>(null);

  // 保存後メッセージは全方式共通。「もう1件記録」は入力欄へ戻す。
  const recordAnother = () => {
    setMessage('');
    requestAnimationFrame(() =>
      inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  };

  useEffect(() => {
    if (props.initialMode) setMode(props.initialMode);
  }, [props.initialMode]);

  const submitEdit = (input: ExperienceInputData) => {
    if (!props.editing) return false;
    const saved = props.onUpdate(props.editing.id, input);
    if (saved) {
      setMessage('経験を更新しました。');
      props.onDoneEditing();
      setFormKey((value) => value + 1);
    }
    return saved;
  };

  return (
    <div>
      <PageHeader
        icon={<BookOpen size={20} />}
        title={props.editing ? '経験を編集' : '経験を記録'}
        subtitle={props.editing ? '元の入力方式は記録に残ります。' : '書きかけは下書きとして残り、再読み込みしても戻ります。'}
        action={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => {
                if (props.experiences.length > 0 && !window.confirm('サンプル6件を今の経験に追加します。既存の経験は消えません。続けますか？')) return;
                setMessage(props.onLoadSamples() ? 'サンプル経験を入れました。' : '保存容量が足りないため、サンプルを入れられませんでした。');
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 transition hover:bg-white/10"
            >
              <Sparkles size={16} /> サンプルで試す
            </button>
            {props.experiences.length > 0 && (
              <button
                onClick={() => props.onNext()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/90 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-400"
              >
                発見へ進む <ArrowRight size={16} />
              </button>
            )}
          </div>
        }
      />
      {message && (
        <p className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/5 px-4 py-3 text-sm text-emerald-100" aria-live="polite">
          {message}
          <button onClick={() => props.onGoLibrary()} className="ml-3 underline underline-offset-4">
            経験一覧を見る
          </button>
          <button onClick={() => props.onNext()} className="ml-3 font-medium underline underline-offset-4">
            発見へ進む
          </button>
          <button onClick={recordAnother} className="ml-3 underline underline-offset-4">
            もう1件記録
          </button>
        </p>
      )}

      {props.editing ? (
        <div className="rounded-3xl border border-white/5 bg-white/[0.03] p-5 sm:p-7">
          <ExperienceForm
            key={`${props.editing.id}-${formKey}`}
            initial={props.editing}
            onSubmit={submitEdit}
            onCancel={props.onDoneEditing}
          />
        </div>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4" role="tablist" aria-label="入力方式">
            {RECORD_MODES.map((item) => {
              const selected = mode === item.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setMode(item.id)}
                  className={`rounded-2xl border p-3 text-left transition sm:rounded-3xl sm:p-4 ${
                    selected
                      ? 'border-sky-300/50 bg-sky-400/10'
                      : 'border-white/5 bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.05]'
                  }`}
                >
                  <item.icon size={20} className={selected ? 'text-sky-300' : 'text-slate-500'} />
                  <span className="mt-2 block text-sm font-medium text-white">{item.label}</span>
                  <span className="mt-1 hidden text-xs leading-relaxed text-slate-400 sm:block">{item.description}</span>
                </button>
              );
            })}
          </div>
          <div ref={inputRef} className="scroll-mt-4 rounded-3xl border border-white/5 bg-white/[0.03] p-5 sm:p-7">
            <InputModes
              mode={mode}
              experiences={props.experiences}
              questionContext={props.questionContext}
              onAdd={props.onAdd}
              onSaved={setMessage}
            />
          </div>
        </>
      )}
    </div>
  );
}
