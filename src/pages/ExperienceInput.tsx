import { useState } from 'react';
import type { Experience } from '@/types/analysis';
import { CATEGORY_OPTIONS } from '@/lib/experienceUtils';
import { Plus, Pencil, Trash2, Sparkles, X } from 'lucide-react';

interface ExperienceInputProps {
  experiences: Experience[];
  onAdd: (input: Omit<Experience, 'id' | 'createdAt'>) => void;
  onUpdate: (id: string, input: Omit<Experience, 'id' | 'createdAt'>) => void;
  onDelete: (id: string) => void;
  onLoadSamples: () => void;
  onNext: () => void;
}

interface FormState {
  id: string | null;
  title: string;
  body: string;
  date: string;
  category: string;
}

const emptyForm: FormState = {
  id: null,
  title: '',
  body: '',
  date: '',
  category: '',
};

export default function ExperienceInput({
  experiences,
  onAdd,
  onUpdate,
  onDelete,
  onLoadSamples,
  onNext,
}: ExperienceInputProps) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({});

  const openNew = () => setForm({ ...emptyForm });
  const openEdit = (e: Experience) =>
    setForm({
      id: e.id,
      title: e.title,
      body: e.body,
      date: e.date ?? '',
      category: e.category ?? '',
    });

  const close = () => {
    setForm(emptyForm);
    setErrors({});
  };

  const submit = () => {
    const nextErrors: typeof errors = {};
    if (!form.title.trim()) nextErrors.title = 'タイトルは必須です';
    if (!form.body.trim()) nextErrors.body = '本文は必須です';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const payload = {
      title: form.title.trim(),
      body: form.body.trim(),
      date: form.date || undefined,
      category: form.category || undefined,
    };
    if (form.id) onUpdate(form.id, payload);
    else onAdd(payload);
    close();
  };

  return (
    <div>
      {/* Actions */}
      <div className="flex flex-wrap gap-3 mb-8">
        <button
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-sky-500/20 hover:bg-sky-400 transition-colors"
        >
          <Plus size={16} />
          経験を追加
        </button>
        <button
          onClick={onLoadSamples}
          className="inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
        >
          <Sparkles size={16} />
          サンプル経験を入れる
        </button>
        {experiences.length > 0 && (
          <button
            onClick={onNext}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/90 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-400 transition-colors sm:ml-auto"
          >
            分析へ進む
          </button>
        )}
      </div>

      {/* Modal-ish inline form */}
      {form !== emptyForm && (form.title !== '' || form.body !== '' || form.id) && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-6">
          <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl border border-white/10 bg-[#101827] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-semibold text-white">
                {form.id ? '経験を編集' : '経験を追加'}
              </h2>
              <button
                onClick={close}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
                aria-label="閉じる"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  タイトル <span className="text-sky-400">必須</span>
                </label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="例: 学園祭で実行委員長を務めた"
                  className="w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition"
                />
                {errors.title && (
                  <p className="mt-1 text-xs text-rose-400">{errors.title}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  本文 <span className="text-sky-400">必須</span>
                </label>
                <textarea
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  rows={4}
                  placeholder="何をしたか、何が大変だったか、何が嬉しかったか…"
                  className="w-full resize-y rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition"
                />
                {errors.body && (
                  <p className="mt-1 text-xs text-rose-400">{errors.body}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    日時 <span className="text-slate-500">任意</span>
                  </label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition [color-scheme:dark]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    カテゴリ <span className="text-slate-500">任意</span>
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm text-white focus:border-sky-400/60 focus:outline-none focus:ring-2 focus:ring-sky-400/20 transition"
                  >
                    <option value="">選択しない</option>
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={submit}
                  className="flex-1 rounded-lg bg-sky-500 py-2.5 text-sm font-medium text-white hover:bg-sky-400 transition-colors"
                >
                  {form.id ? '更新する' : '追加する'}
                </button>
                <button
                  onClick={close}
                  className="rounded-lg bg-white/5 px-4 py-2.5 text-sm text-slate-300 ring-1 ring-white/10 hover:bg-white/10 transition-colors"
                >
                  キャンセル
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* List */}
      {experiences.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-12 text-center">
          <p className="text-slate-400 text-sm">
            まだ経験が登録されていません。
            <br />
            「サンプル経験を入れる」ボタンですぐにデモできます。
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {experiences.map((e) => (
            <li
              key={e.id}
              className="group rounded-2xl border border-white/5 bg-white/[0.03] p-5 hover:border-white/10 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1.5">
                    {e.category && (
                      <span className="rounded-md bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-300 ring-1 ring-sky-400/20">
                        {e.category}
                      </span>
                    )}
                    {e.date && (
                      <span className="text-[11px] text-slate-500">{e.date}</span>
                    )}
                  </div>
                  <h3 className="font-medium text-white text-sm sm:text-base leading-relaxed">
                    {e.title}
                  </h3>
                  <p className="mt-1.5 text-sm text-slate-400 leading-relaxed line-clamp-2">
                    {e.body}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5 opacity-60 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => openEdit(e)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-sky-300 transition-colors"
                    aria-label="編集"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    onClick={() => onDelete(e.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-rose-400 transition-colors"
                    aria-label="削除"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
