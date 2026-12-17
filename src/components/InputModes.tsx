import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Experience,
  ExperiencePhoto,
  YesNoAnswer,
} from '@/types/analysis';
import type { ExperienceInput } from '@/hooks/useAppData';
import PhotoPicker from '@/components/PhotoPicker';
import {
  buildChoiceQuestions,
  buildYesNoPrompts,
  YES_NO_PROMPTS,
  type QuestionContext,
} from '@/lib/inputQuestions';
import {
  clearInputDraft,
  loadChoiceRecentPromptIds,
  loadInputDrafts,
  loadYesNoAnswered,
  loadYesNoSignals,
  saveChoiceRecentPromptIds,
  saveInputDraft,
  saveYesNoAnswered,
  saveYesNoSignals,
  type YesNoAnsweredState,
} from '@/services/experienceStorage';
import { CATEGORY_OPTIONS } from '@/lib/experienceUtils';
import { Check, Save, ThumbsUp } from 'lucide-react';
import type { RecordMode } from '@/lib/recordModes';


const inputClass =
  'w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20';

interface Props {
  mode: RecordMode;
  experiences: Experience[];
  questionContext?: QuestionContext;
  onAdd: (input: ExperienceInput) => boolean;
  onSaved: (message: string) => void;
}

export default function InputModes({ mode, experiences, questionContext, onAdd, onSaved }: Props) {
  // 方式を切り替えても書きかけが消えないよう、全方式を保持して表示だけ切り替える。
  return (
    <>
      <div hidden={mode !== 'free-text'}><FreeTextMode onAdd={onAdd} onSaved={onSaved} /></div>
      <div hidden={mode !== 'photo'}><PhotoMode onAdd={onAdd} onSaved={onSaved} /></div>
      <div hidden={mode !== 'choice'}><ChoiceMode experiences={experiences} questionContext={questionContext} onAdd={onAdd} onSaved={onSaved} /></div>
      <div hidden={mode !== 'yes-no'}><YesNoMode experiences={experiences} questionContext={questionContext} onAdd={onAdd} onSaved={onSaved} /></div>
    </>
  );
}

function RequiredMark() {
  return <span className="ml-2 rounded bg-rose-400/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-200 ring-1 ring-rose-300/25">必須</span>;
}

function CategoryPicker({
  categories,
  onChange,
}: {
  categories: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-slate-400">カテゴリ（任意・複数可）</p>
      <div className="flex flex-wrap gap-2">
        {CATEGORY_OPTIONS.map((category) => {
          const selected = categories.includes(category);
          return (
            <button
              key={category}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                onChange(
                  selected
                    ? categories.filter((item) => item !== category)
                    : [...categories, category],
                )
              }
              className={`rounded-full px-3 py-1.5 text-xs ring-1 transition ${
                selected
                  ? 'bg-sky-400/20 text-sky-100 ring-sky-300/50'
                  : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FreeTextMode({ onAdd, onSaved }: Pick<Props, 'onAdd' | 'onSaved'>) {
  // 画面を離れたり再読み込みしたりしても書きかけが戻るよう、下書きから復元して変更のたびに保存する
  const [initialDraft] = useState(() => loadInputDrafts().freeText);
  const [body, setBody] = useState(initialDraft?.body ?? '');
  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [date, setDate] = useState(initialDraft?.date ?? '');
  const [categories, setCategories] = useState<string[]>(
    initialDraft?.categories ?? [],
  );
  const [error, setError] = useState('');

  useEffect(() => {
    saveInputDraft('freeText', { body, title, date, categories });
  }, [body, title, date, categories]);

  const save = () => {
    if (!body.trim()) {
      setError('一文だけでも書いてください。');
      return;
    }
    const saved = onAdd({
      title: title.trim() || body.trim().slice(0, 36),
      body: body.trim(),
      date: date || undefined,
      categories,
      category: categories[0],
      answers: { inputMode: 'free-text' },
      ratings: {},
      sourceType: 'text',
    });
    if (!saved) {
      setError('保存容量が足りないため保存できませんでした。');
      return;
    }
    setBody('');
    setTitle('');
    setDate('');
    setCategories([]);
    setError('');
    clearInputDraft('freeText');
    onSaved('自由記述の経験を保存しました。');
  };

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="free-text-body" className="mb-2 block text-sm font-medium text-white">
          2026年、どんな経験があった？<RequiredMark />
        </label>
        <textarea
          id="free-text-body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={7}
          placeholder="短くても、長くても大丈夫です。何をしたか、何を感じたか、思いつくまま書いてください。"
          className={`${inputClass} min-h-44 resize-y text-base leading-relaxed`}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') save();
          }}
        />
        <p className="mt-1.5 text-[11px] text-slate-500">一文でも保存できます。Ctrl / Cmd + Enterでも保存できます。書きかけは下書きとしてこのブラウザに残ります。</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px]">
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="タイトル（任意）" className={inputClass} />
          <input type="date" value={date} title="日付（任意）" onChange={(event) => setDate(event.target.value)} aria-label="経験の日付" className={`${inputClass} [color-scheme:dark]`} />
        </div>
      </div>
      <CategoryPicker categories={categories} onChange={setCategories} />
      {error && <p className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-200">{error}</p>}
      <button type="button" onClick={save} disabled={!body.trim()} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-medium text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none">
        <Save size={16} /> 経験を保存する
      </button>
      {!body.trim() && <span className="ml-3 text-xs text-slate-500">本文を書くと保存できます</span>}
    </div>
  );
}

function PhotoMode({ onAdd, onSaved }: Pick<Props, 'onAdd' | 'onSaved'>) {
  const [photo, setPhoto] = useState<ExperiencePhoto | undefined>();
  // 下書きに残すのはメモとカテゴリだけ。写真dataUrlと写真の説明文は残さない
  const [initialDraft] = useState(() => loadInputDrafts().photo);
  const [note, setNote] = useState(initialDraft?.note ?? '');
  const [categories, setCategories] = useState<string[]>(
    initialDraft?.categories ?? [],
  );
  const [error, setError] = useState('');

  useEffect(() => {
    saveInputDraft('photo', { note, categories });
  }, [note, categories]);

  const save = () => {
    if (!photo) {
      setError('写真を選んでください。');
      return;
    }
    const description = photo.description?.trim() || note.trim();
    const saved = onAdd({
      title: description.slice(0, 36) || '写真の記録',
      body: note.trim(),
      categories,
      category: categories[0],
      photo: { ...photo, description: description || photo.description },
      answers: { inputMode: 'photo' },
      ratings: {},
      sourceType: note.trim() ? 'mixed' : 'photo',
    });
    if (!saved) {
      setError('保存容量が足りないため保存できませんでした。写真を小さくするか、不要な経験を減らしてください。');
      return;
    }
    setPhoto(undefined);
    setNote('');
    setCategories([]);
    setError('');
    clearInputDraft('photo');
    onSaved('写真の経験を保存しました。');
  };

  return (
    <div className="space-y-5">
      <p className="rounded-2xl border border-violet-400/20 bg-violet-400/5 px-4 py-3 text-sm leading-relaxed text-violet-100">
        写真分析はデモです。写真は外部へ送らず、説明文だけを分析に使います。詳しくは設定へ。
      </p>
      <div>
        <p className="mb-2 text-sm font-medium text-white">写真<RequiredMark /></p>
        <PhotoPicker photo={photo} onChange={setPhoto} />
      </div>
      <div>
        <label htmlFor="photo-note" className="mb-2 block text-sm font-medium text-white">
          この写真の経験について一言（任意）
        </label>
        <textarea
          id="photo-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={3}
          placeholder="どこで、誰と、何をしていた写真ですか？その時どう感じましたか？"
          className={`${inputClass} resize-y leading-relaxed`}
        />
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
          メモとカテゴリは下書きとして残ります。写真そのものは残らないため、再読み込み後は選び直してください。
        </p>
      </div>
      <CategoryPicker categories={categories} onChange={setCategories} />
      {error && <p className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-200">{error}</p>}
      <button type="button" onClick={save} disabled={!photo} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-medium text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none">
        <Save size={16} /> 写真の経験を保存する
      </button>
      {!photo && <span className="ml-3 text-xs text-slate-500">写真を選ぶと保存できます</span>}
    </div>
  );
}

function ChoiceMode({ experiences, questionContext, onAdd, onSaved }: Omit<Props, 'mode'>) {
  const baseQuestions = useMemo(
    () => buildChoiceQuestions(experiences, new Date(), questionContext),
    [experiences, questionContext],
  );
  // 直近に出した質問を後ろへ回し、同じ質問が連続しないようにする。
  const [recentIds, setRecentIds] = useState<string[]>(() => loadChoiceRecentPromptIds());
  const questions = useMemo(() => {
    const rank = (id: string) => {
      const index = recentIds.lastIndexOf(id);
      return index === -1 ? -1 : index;
    };
    return [...baseQuestions].sort((a, b) => rank(a.id) - rank(b.id));
  }, [baseQuestions, recentIds]);
  const question = questions[0];
  // 下書きは同じ質問が表示されている時だけ復元する。質問が変われば、
  // 画面内の書きかけと同じく下書きも捨てる（古い回答が後から戻らないように）。
  const [initialDraft] = useState(() => loadInputDrafts().choice);
  const restoredDraft =
    initialDraft?.promptId === question.id ? initialDraft : undefined;
  const [selected, setSelected] = useState<string[]>(() =>
    restoredDraft
      ? restoredDraft.selected.filter((option) =>
          question.options.includes(option),
        )
      : [],
  );
  const [note, setNote] = useState(restoredDraft?.note ?? '');
  const [error, setError] = useState('');
  const questionIdRef = useRef(question.id);
  useEffect(() => {
    // 表示中の質問と違う下書きは古いものとして消す
    if (initialDraft && initialDraft.promptId !== questionIdRef.current) {
      clearInputDraft('choice');
    }
  }, [initialDraft]);
  useEffect(() => {
    if (questionIdRef.current !== question.id) {
      questionIdRef.current = question.id;
      setSelected([]);
      setNote('');
      setError('');
      clearInputDraft('choice');
    }
  }, [question.id]);

  const markShown = (id: string) => {
    setRecentIds((current) => {
      const next = [...current.filter((item) => item !== id), id];
      saveChoiceRecentPromptIds(next);
      return next;
    });
  };

  const save = () => {
    if (selected.length === 0) {
      setError('どれか1つ選んでください。');
      return;
    }
    const body = [
      `質問「${question.label}」への回答：${selected.join('、')}。`,
      note.trim(),
    ]
      .filter(Boolean)
      .join('\n');
    const saved = onAdd({
      title: selected[0],
      body,
      categories: question.categories,
      category: question.categories[0],
      answers: {
        inputMode: 'choice',
        prompt: question.label,
        promptId: question.id,
        selectedOptions: selected,
        choices: selected,
      },
      ratings: {},
      sourceType: 'choice',
    });
    if (!saved) {
      setError('保存容量が足りないため保存できませんでした。');
      return;
    }
    setSelected([]);
    setNote('');
    setError('');
    clearInputDraft('choice');
    markShown(question.id);
    onSaved('選択式質問の回答を経験として保存しました。次の質問を表示しています。');
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5">
        <p className="text-xs text-cyan-200/80">{question.context} ・ 当てはまるものを選んでください（複数可）<RequiredMark /></p>
        <h3 className="mt-2 text-lg font-medium leading-relaxed text-white">{question.label}</h3>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {question.options.map((option) => {
            const isSelected = selected.includes(option);
            return (
              <button
                key={option}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  const next = isSelected
                    ? selected.filter((item) => item !== option)
                    : [...selected, option];
                  setSelected(next);
                  saveInputDraft('choice', {
                    promptId: question.id,
                    selected: next,
                    note,
                  });
                }}
                className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-sm ring-1 transition ${
                  isSelected
                    ? 'bg-cyan-400/20 text-cyan-50 ring-cyan-300/60'
                    : 'bg-white/[0.03] text-slate-300 ring-white/10 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {option}
                {isSelected && <Check size={16} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <label htmlFor="choice-note" className="mb-2 block text-sm font-medium text-white">
          補足があれば一言（任意）
        </label>
        <input
          id="choice-note"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            saveInputDraft('choice', {
              promptId: question.id,
              selected,
              note: event.target.value,
            });
          }}
          placeholder="具体的な出来事を短く"
          className={inputClass}
        />
      </div>
      {error && <p className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-200">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={save} disabled={selected.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-medium text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none">
          <Save size={16} /> 回答を経験として保存
        </button>
        <button
          type="button"
          onClick={() => {
            setSelected([]);
            setNote('');
            setError('');
            clearInputDraft('choice');
            markShown(question.id);
          }}
          className="rounded-xl bg-white/5 px-4 py-3 text-sm text-slate-300 ring-1 ring-white/10 transition hover:bg-white/10"
        >
          別の質問にする
        </button>
      </div>
    </div>
  );
}

/**
 * 回答済み質問を初期化する。
 * 保存済み状態がなければ、既存の経験（Yes保存分）と好み信号（No/分からない分）から移行する。
 */
function initialYesNoAnswered(
  experiences: Experience[],
  knownPromptIds: string[] = [],
): YesNoAnsweredState {
  const stored = loadYesNoAnswered();
  if (stored) return stored;
  const answers: YesNoAnsweredState['answers'] = {};
  const promptIds = new Set([
    ...YES_NO_PROMPTS.map((prompt) => prompt.id),
    ...knownPromptIds,
  ]);
  experiences.forEach((experience) => {
    const promptId = experience.answers?.promptId;
    if (
      promptId &&
      promptIds.has(promptId) &&
      (experience.answers?.inputMode === 'yes-no' || experience.sourceType === 'yes-no')
    ) {
      answers[promptId] = { answer: 'yes', answeredAt: experience.createdAt };
    }
  });
  loadYesNoSignals().forEach((signal) => {
    if (promptIds.has(signal.promptId) && !answers[signal.promptId]) {
      answers[signal.promptId] = { answer: signal.answer, answeredAt: signal.answeredAt };
    }
  });
  const migrated: YesNoAnsweredState = { migrated: true, answers };
  saveYesNoAnswered(migrated);
  return migrated;
}

function YesNoMode({ experiences, questionContext, onAdd, onSaved }: Omit<Props, 'mode'>) {
  const [answered, setAnswered] = useState<YesNoAnsweredState>(() =>
    initialYesNoAnswered(experiences),
  );
  const prompts = useMemo(
    () =>
      buildYesNoPrompts(experiences, {
        ...questionContext,
        yesNoAnswers: answered.answers,
        yesNoSignals: loadYesNoSignals(),
      }),
    [experiences, questionContext, answered.answers],
  );
  const prompt = prompts[0];
  const answeredCount = Object.keys(answered.answers).length;
  const totalCount = answeredCount + prompts.length;

  const markAnswered = (promptId: string, value: YesNoAnswer) => {
    setAnswered((current) => {
      const next: YesNoAnsweredState = {
        migrated: true,
        answers: {
          ...current.answers,
          [promptId]: { answer: value, answeredAt: new Date().toISOString() },
        },
      };
      saveYesNoAnswered(next);
      return next;
    });
  };

  const reset = () => {
    if (!window.confirm('Yes/Noの回答済み状態をリセットしますか？保存済みの経験は消えません。')) return;
    const next: YesNoAnsweredState = { migrated: true, answers: {} };
    saveYesNoAnswered(next);
    saveYesNoSignals([]);
    setAnswered(next);
    onSaved('Yes/No質問をリセットしました。最初から答えられます。');
  };

  const answer = (value: YesNoAnswer) => {
    if (!prompt) return;
    if (value === 'yes') {
      const saved = onAdd({
        title: prompt.experienceTitle,
        body: prompt.experienceBody,
        categories: prompt.categories,
        category: prompt.categories[0],
        answers: {
          inputMode: 'yes-no',
          prompt: prompt.label,
          promptId: prompt.id,
          yesNo: { [prompt.id]: 'yes' },
        },
        ratings: {},
        sourceType: 'yes-no',
      });
      if (!saved) {
        // 保存できていない質問は回答済みにしない（再試行できるように）
        onSaved('保存容量が足りないため保存できませんでした。');
        return;
      }
      onSaved(`「${prompt.experienceTitle}」を経験として保存しました。`);
    } else {
      // No / 分からないは経験として断定せず、好み信号として軽く残すだけ
      const signals = loadYesNoSignals().filter(
        (signal) => signal.promptId !== prompt.id,
      );
      saveYesNoSignals([
        ...signals,
        { promptId: prompt.id, answer: value, answeredAt: new Date().toISOString() },
      ]);
      onSaved(
        value === 'no'
          ? '分かりました。経験としては記録せず、好みの手がかりとしてだけ残します。'
          : '分からない、で大丈夫です。経験としては記録しません。',
      );
    }
    markAnswered(prompt.id, value);
  };

  if (!prompt) {
    return (
      <div className="space-y-5">
        <div className="rounded-3xl border border-emerald-400/20 bg-emerald-400/5 p-6 text-center sm:p-8">
          <p className="text-xs text-emerald-200/70">
            {answeredCount} 問 回答済み
          </p>
          <h3 className="mx-auto mt-3 max-w-xl text-xl font-medium leading-relaxed text-white">
            Yes/No質問はすべて回答済みです
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-400">
            同じ質問は繰り返し出しません。もう一度答えたい場合はリセットしてください（保存済みの経験は消えません）。
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 rounded-2xl bg-white/5 px-6 py-3 text-sm text-slate-200 ring-1 ring-white/15 transition hover:bg-white/10"
          >
            質問をリセットする
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-slate-400">
        「はい」だけを経験として保存します。「いいえ」「分からない」は好みの手がかりとして残すだけです。
      </p>
      <div className="rounded-3xl border border-emerald-400/20 bg-emerald-400/5 p-6 text-center sm:p-8">
        <p className="text-xs text-emerald-200/70">
          質問 {answeredCount + 1} / {totalCount}
        </p>
        {prompt.reason && (
          <p className="mx-auto mt-2 max-w-md text-xs text-slate-500">{prompt.reason}</p>
        )}
        <h3 className="mx-auto mt-3 max-w-xl text-xl font-medium leading-relaxed text-white sm:text-2xl">
          {prompt.label}
        </h3>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => answer('yes')} className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-6 py-3 text-sm font-medium text-white shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400">
            <ThumbsUp size={16} /> はい
          </button>
          <button type="button" onClick={() => answer('no')} className="rounded-2xl bg-white/5 px-6 py-3 text-sm text-slate-200 ring-1 ring-white/15 transition hover:bg-white/10">
            いいえ
          </button>
          <button type="button" onClick={() => answer('unknown')} className="rounded-2xl bg-white/5 px-6 py-3 text-sm text-slate-400 ring-1 ring-white/10 transition hover:bg-white/10">
            分からない
          </button>
        </div>
      </div>
      {answeredCount > 0 && (
        <button
          type="button"
          onClick={reset}
          className="text-xs text-slate-500 underline-offset-4 hover:text-slate-300 hover:underline"
        >
          回答済みの質問をリセットする
        </button>
      )}
    </div>
  );
}
