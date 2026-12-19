import { useMemo, useState } from 'react';
import type {
  Experience,
  ExperiencePhoto,
  ExperienceRatings,
  YesNoAnswer,
} from '@/types/analysis';
import type { ExperienceInput } from '@/hooks/useAppData';
import {
  CATEGORY_OPTIONS,
  CHOICE_OPTIONS,
  FOLLOW_UP_QUESTIONS,
  YES_NO_QUESTIONS,
  experienceCategories,
} from '@/lib/experienceUtils';
import PhotoPicker from '@/components/PhotoPicker';
import { Save, Sparkles, X } from 'lucide-react';

interface ExperienceFormProps {
  initial?: Experience | null;
  onSubmit: (input: ExperienceInput) => boolean;
  onCancel?: () => void;
}

const RATING_FIELDS: Array<{
  key: keyof ExperienceRatings;
  label: string;
}> = [
  { key: 'fun', label: '楽しさ' },
  { key: 'difficulty', label: '難しさ' },
  { key: 'retry', label: 'また挑戦したい度' },
  { key: 'initiative', label: '自分から取り組んだ度' },
];

const inputClass =
  'w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20';

export default function ExperienceForm({
  initial,
  onSubmit,
  onCancel,
}: ExperienceFormProps) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  // 保存値がISO日時でも、date入力へ渡せるよう日付部分だけを初期値にする。
  const [date, setDate] = useState(initial?.date?.slice(0, 10) ?? '');
  const [categories, setCategories] = useState<string[]>(
    initial ? experienceCategories(initial) : [],
  );
  const [photo, setPhoto] = useState<ExperiencePhoto | undefined>(
    initial?.photo,
  );
  const [yesNo, setYesNo] = useState<Record<string, YesNoAnswer>>(
    initial?.answers?.yesNo ?? {},
  );
  const [choices, setChoices] = useState<string[]>(
    initial?.answers?.choices ?? [],
  );
  const [otherChoice, setOtherChoice] = useState(
    initial?.answers?.otherChoice ?? '',
  );
  const [followUps, setFollowUps] = useState<Record<string, string>>(
    initial?.answers?.followUps ?? {},
  );
  const [ratings, setRatings] = useState<ExperienceRatings>(
    initial?.ratings ?? {},
  );
  const [showFollowUps, setShowFollowUps] = useState(false);
  const [followUpsSkipped, setFollowUpsSkipped] = useState(false);
  const [error, setError] = useState('');

  const isShort = useMemo(
    () => body.trim().length < 80 && !photo?.description?.trim(),
    [body, photo],
  );

  const buildInput = (): ExperienceInput => {
    const derivedTitle =
      title.trim() ||
      body.trim().slice(0, 36) ||
      photo?.description?.trim().slice(0, 36) ||
      '写真の記録';
    return {
      title: derivedTitle,
      body: body.trim(),
      date: date || undefined,
      categories,
      category: categories[0],
      photo,
      answers: {
        ...initial?.answers,
        yesNo,
        choices,
        otherChoice: otherChoice.trim(),
        followUps,
        inputMode: initial?.answers?.inputMode ?? 'detailed',
      },
      ratings,
      sourceType:
        initial?.sourceType ??
        (photo ? (body.trim() ? 'mixed' : 'photo') : 'text'),
    };
  };

  const save = () => {
    if (!body.trim() && !photo) {
      setError('自由記述か写真のどちらかを入れてください。');
      return;
    }
    if (!initial && isShort && !showFollowUps && !followUpsSkipped) {
      setShowFollowUps(true);
      setError('');
      return;
    }
    if (!onSubmit(buildInput())) {
      setError(
        '保存容量が足りないため保存できませんでした。写真を削除するか、不要な経験を減らしてください。',
      );
    }
  };

  const toggleListValue = (
    value: string,
    list: string[],
    setter: (next: string[]) => void,
  ) => {
    setter(
      list.includes(value)
        ? list.filter((item) => item !== value)
        : [...list, value],
    );
  };

  return (
    <div className="space-y-7">
      <section>
        <label className="mb-2 block text-sm font-medium text-white">
          2026年、どんな経験があった？
        </label>
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={7}
          placeholder="短くても、長くても大丈夫です。何をしたか、何を感じたか、思いつくまま書いてください。"
          className={`${inputClass} min-h-44 resize-y text-base leading-relaxed`}
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_180px]">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="タイトル（任意・空なら本文から付けます）"
            className={inputClass}
          />
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            aria-label="経験の日付"
            className={`${inputClass} [color-scheme:dark]`}
          />
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium text-white">写真から記録</h3>
        <PhotoPicker photo={photo} onChange={setPhoto} />
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium text-white">
          カテゴリ（複数選べます）
        </h3>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_OPTIONS.map((category) => {
            const selected = categories.includes(category);
            return (
              <button
                key={category}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  toggleListValue(category, categories, setCategories)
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
      </section>

      <section className="rounded-2xl border border-white/5 bg-white/[0.02] p-4 sm:p-5">
        <h3 className="text-sm font-medium text-white">簡単な質問（任意）</h3>
        <p className="mt-1 text-xs text-slate-500">
          未回答のまま保存できます。未回答を「いいえ」としては扱いません。
        </p>
        <div className="mt-4 space-y-4">
          {YES_NO_QUESTIONS.map((question) => (
            <div
              key={question.id}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="text-sm text-slate-300">{question.label}</span>
              <div className="flex gap-1.5">
                {(
                  [
                    ['yes', 'はい'],
                    ['no', 'いいえ'],
                    ['unknown', '分からない'],
                  ] as Array<[YesNoAnswer, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={yesNo[question.id] === value}
                    onClick={() =>
                      setYesNo((current) => ({
                        ...current,
                        [question.id]: value,
                      }))
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs ring-1 transition ${
                      yesNo[question.id] === value
                        ? 'bg-cyan-400/20 text-cyan-100 ring-cyan-300/50'
                        : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-medium text-white">
          印象に残ったこと（複数選べます）
        </h3>
        <div className="flex flex-wrap gap-2">
          {CHOICE_OPTIONS.map((choice) => {
            const selected = choices.includes(choice);
            return (
              <button
                key={choice}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleListValue(choice, choices, setChoices)}
                className={`rounded-full px-3 py-1.5 text-xs ring-1 transition ${
                  selected
                    ? 'bg-violet-400/20 text-violet-100 ring-violet-300/50'
                    : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'
                }`}
              >
                {choice}
              </button>
            );
          })}
        </div>
        <input
          value={otherChoice}
          onChange={(event) => setOtherChoice(event.target.value)}
          placeholder="その他（任意）"
          className={`${inputClass} mt-3`}
        />
      </section>

      <section>
        <h3 className="mb-3 text-sm font-medium text-white">
          5段階評価（任意）
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {RATING_FIELDS.map((field) => (
            <div
              key={field.key}
              className="rounded-xl border border-white/5 bg-white/[0.02] p-3"
            >
              <p className="mb-2 text-xs text-slate-400">{field.label}</p>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${field.label} ${value}`}
                    aria-pressed={ratings[field.key] === value}
                    onClick={() =>
                      setRatings((current) => ({
                        ...current,
                        [field.key]:
                          current[field.key] === value ? undefined : value,
                      }))
                    }
                    className={`h-8 w-8 rounded-lg text-xs ring-1 transition ${
                      ratings[field.key] === value
                        ? 'bg-amber-400/25 text-amber-100 ring-amber-300/50'
                        : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {showFollowUps && (
        <section className="rounded-2xl border border-violet-400/20 bg-violet-400/5 p-4 sm:p-5">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 shrink-0 text-violet-300" size={17} />
            <div>
              <h3 className="text-sm font-medium text-white">
                AI追加質問（デモ）
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                入力が短いため、分析の材料を増やす質問を最大3問だけ出しています。答えなくても保存できます。
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-5">
            {FOLLOW_UP_QUESTIONS.map((question) => (
              <div key={question.id}>
                <p className="mb-2 text-sm text-slate-200">{question.label}</p>
                <div className="flex flex-wrap gap-2">
                  {question.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={followUps[question.id] === option}
                      onClick={() =>
                        setFollowUps((current) => ({
                          ...current,
                          [question.id]: option,
                        }))
                      }
                      className={`rounded-full px-3 py-1.5 text-xs ring-1 transition ${
                        followUps[question.id] === option
                          ? 'bg-violet-400/25 text-violet-50 ring-violet-300/60'
                          : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setFollowUpsSkipped(true);
              setShowFollowUps(false);
            }}
            className="mt-4 text-xs text-slate-400 underline-offset-4 hover:text-white hover:underline"
          >
            質問をスキップする
          </button>
        </section>
      )}

      {error && (
        <p className="rounded-xl border border-rose-400/20 bg-rose-400/5 px-4 py-3 text-sm text-rose-200">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => save()}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-medium text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
        >
          <Save size={16} />
          {showFollowUps
            ? '答えて保存する'
            : initial
              ? '変更を保存する'
              : '経験を保存する'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={() => onCancel()}
            className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-3 text-sm text-slate-300 ring-1 ring-white/10 transition hover:bg-white/10"
          >
            <X size={16} /> キャンセル
          </button>
        )}
      </div>
    </div>
  );
}
