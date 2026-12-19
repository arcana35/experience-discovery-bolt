import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import useModalFocus from '@/hooks/useModalFocus';
import {
  CATEGORY_OPTIONS,
  FOLLOW_UP_QUESTIONS,
  YES_NO_QUESTIONS,
  experienceCategories,
  experienceSourceLabel,
  experienceText,
  experienceTitle,
  formatDate,
} from '@/lib/experienceUtils';
import { ArrowRight, BookOpen, Pencil, Search, Trash2, X } from 'lucide-react';

interface Props {
  experiences: Experience[];
  analyzedIds: Set<string>;
  onEdit: (experience: Experience) => void;
  onDelete: (id: string) => boolean;
  onGoInput: () => void;
  initialSelectedId?: string | null;
  onInitialSelectedConsumed?: () => void;
}

type SortOrder = 'newest' | 'oldest';
type AnalysisFilter = 'all' | 'analyzed' | 'unanalyzed';

const RATING_LABELS = [
  ['fun', '楽しさ'],
  ['difficulty', '難しさ'],
  ['retry', 'また挑戦したい度'],
  ['initiative', '自分から取り組んだ度'],
] as const;

export default function ExperienceLibrary(props: Props) {
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('');
  const [analysisFilter, setAnalysisFilter] = useState<AnalysisFilter>('all');
  const [sort, setSort] = useState<SortOrder>('newest');
  const [selectedId, setSelectedId] = useState<string | null>(props.initialSelectedId ?? null);

  const filtered = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return props.experiences
      .filter((experience) => {
        if (query && !experienceText(experience).toLowerCase().includes(query)) return false;
        if (category && !experienceCategories(experience).includes(category)) return false;
        const analyzed = props.analyzedIds.has(experience.id);
        if (analysisFilter === 'analyzed' && !analyzed) return false;
        if (analysisFilter === 'unanalyzed' && analyzed) return false;
        return true;
      })
      .sort((a, b) => {
        const left = a.date ?? a.createdAt;
        const right = b.date ?? b.createdAt;
        return sort === 'newest' ? right.localeCompare(left) : left.localeCompare(right);
      });
  }, [analysisFilter, category, keyword, props.analyzedIds, props.experiences, sort]);

  useEffect(() => {
    if (props.initialSelectedId) props.onInitialSelectedConsumed?.();
    // 初回表示でだけ消費する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const selected = props.experiences.find((experience) => experience.id === selectedId) ?? null;
  const hasFilters = Boolean(keyword || category || analysisFilter !== 'all');
  const closeDetail = useCallback(() => setSelectedId(null), []);
  const { dialogRef, titleId, captureTrigger } = useModalFocus(selected !== null, closeDetail);
  const selectClass =
    'rounded-xl border border-white/10 bg-[#101827] px-3 py-2.5 text-sm text-slate-200 focus:border-sky-400/60 focus:outline-none';

  return (
    <div>
      <PageHeader
        icon={<BookOpen size={20} />}
        title="経験一覧"
        subtitle="記録した経験を検索・絞り込みし、写真や回答まで確認できます。"
      />

      <div className="mb-6 grid gap-3 rounded-3xl border border-white/5 bg-white/[0.03] p-4 md:grid-cols-[1fr_170px_170px_150px]">
        <label className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="キーワードで検索"
            className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
          />
          {keyword && (
            <button type="button" onClick={() => setKeyword('')} aria-label="検索をクリア" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white">
              <X size={15} />
            </button>
          )}
        </label>
        <select value={category} onChange={(event) => setCategory(event.target.value)} className={selectClass} aria-label="カテゴリで絞り込む">
          <option value="">すべてのカテゴリ</option>
          {CATEGORY_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select value={analysisFilter} onChange={(event) => setAnalysisFilter(event.target.value as AnalysisFilter)} className={selectClass} aria-label="分析状態で絞り込む">
          <option value="all">分析状態：すべて</option>
          <option value="analyzed">分析済み</option>
          <option value="unanalyzed">未分析</option>
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value as SortOrder)} className={selectClass} aria-label="日付順">
          <option value="newest">新しい順</option>
          <option value="oldest">古い順</option>
        </select>
      </div>

      <p className="mb-4 flex flex-wrap items-center gap-3 text-xs text-slate-500" aria-live="polite">
        {filtered.length}件を表示しています
        {hasFilters && (
          <button
            onClick={() => { setKeyword(''); setCategory(''); setAnalysisFilter('all'); }}
            className="font-medium text-sky-300 underline underline-offset-4 hover:text-sky-200"
          >
            絞り込みを解除
          </button>
        )}
      </p>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-12 text-center">
          <p className="text-sm text-slate-400">
            {props.experiences.length === 0
              ? 'まだ経験が登録されていません。'
              : '条件に合う経験がありません。検索や絞り込みを変えてみてください。'}
          </p>
          {props.experiences.length === 0 ? (
            <button onClick={() => props.onGoInput()} className="mt-4 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-400">
              経験を記録する
            </button>
          ) : (
            <button onClick={() => { setKeyword(''); setCategory(''); setAnalysisFilter('all'); }} className="mt-4 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">
              絞り込みを解除して全部見る
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((experience) => {
            const analyzed = props.analyzedIds.has(experience.id);
            return (
              <article key={experience.id} className="overflow-hidden rounded-3xl border border-white/5 bg-white/[0.03] transition hover:border-sky-300/25">
                <button onClick={(event) => { captureTrigger(event.currentTarget); setSelectedId(experience.id); }} className="block w-full text-left">
                  {experience.photo ? (
                    <img src={experience.photo.dataUrl} alt="" className="h-40 w-full object-cover" />
                  ) : (
                    <div className="flex h-24 items-end bg-[#10233f] p-4">
                      <span className="text-xs text-sky-200/70">{experienceSourceLabel(experience)}の記録</span>
                    </div>
                  )}
                  <div className="p-5">
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] ring-1 ${analyzed ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/25' : 'bg-slate-400/10 text-slate-300 ring-slate-300/20'}`}>
                        {analyzed ? '分析済み' : '未分析'}
                      </span>
                      <span className="rounded-md bg-violet-400/10 px-2 py-0.5 text-[11px] text-violet-200 ring-1 ring-violet-300/25">
                        {experienceSourceLabel(experience)}
                      </span>
                      {experienceCategories(experience).map((item) => (
                        <span key={item} className="rounded-md bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-200 ring-1 ring-sky-300/20">{item}</span>
                      ))}
                    </div>
                    <h2 className="line-clamp-2 font-medium leading-relaxed text-white">{experienceTitle(experience)}</h2>
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-400">
                      {experience.body || experience.photo?.description || experience.photo?.aiDescription || '写真の記録'}
                    </p>
                    <p className="mt-3 text-[11px] text-slate-500">{formatDate(experience.date)}</p>
                  </div>
                </button>
                <div className="flex gap-2 border-t border-white/5 px-5 py-3">
                  <button onClick={() => props.onEdit(experience)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2.5 text-xs text-slate-300 hover:bg-white/5 hover:text-sky-200"><Pencil size={14} /> 編集</button>
                  <button
                    onClick={() => {
                      if (window.confirm(`「${experienceTitle(experience)}」を削除しますか？直後なら「元に戻す」で戻せます。`)) props.onDelete(experience.id);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2.5 text-xs text-slate-300 hover:bg-rose-400/10 hover:text-rose-200"
                  >
                    <Trash2 size={14} /> 削除
                  </button>
                  <button onClick={(event) => { captureTrigger(event.currentTarget); setSelectedId(experience.id); }} className="ml-auto inline-flex items-center gap-1 rounded-lg px-3 py-2.5 text-xs font-medium text-sky-300 hover:bg-sky-400/10 hover:text-sky-200">
                    詳細 <ArrowRight size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selected && (
        <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm focus:outline-none sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={(event) => { if (event.target === event.currentTarget) closeDetail(); }}>
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#101827] shadow-2xl sm:rounded-3xl">
            {selected.photo && <img src={selected.photo.dataUrl} alt={selected.photo.description || '経験の写真'} className="max-h-80 w-full object-cover" />}
            <div className="p-5 sm:p-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">{formatDate(selected.date)} ・ {experienceSourceLabel(selected)} ・ {props.analyzedIds.has(selected.id) ? '分析済み' : '未分析'}</p>
                  <h2 id={titleId} className="mt-1 text-xl font-semibold leading-relaxed text-white">{experienceTitle(selected)}</h2>
                </div>
                <button autoFocus onClick={closeDetail} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="詳細を閉じる"><X size={18} /></button>
              </div>

              {experienceCategories(selected).length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {experienceCategories(selected).map((item) => <span key={item} className="rounded-md bg-sky-400/10 px-2 py-1 text-xs text-sky-200 ring-1 ring-sky-300/20">{item}</span>)}
                </div>
              )}

              {selected.answers?.prompt && (
                <section className="mt-5 rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-4">
                  <h3 className="text-xs font-medium text-cyan-200">入力時の質問</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-200">{selected.answers.prompt}</p>
                  {selected.answers.selectedOptions?.length ? (
                    <p className="mt-2 text-xs text-slate-400">選択：{selected.answers.selectedOptions.join('、')}</p>
                  ) : null}
                </section>
              )}
              {selected.body && <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-slate-200">{selected.body}</p>}
              {selected.photo?.description && (
                <section className="mt-5"><h3 className="text-xs font-medium text-slate-400">写真の説明</h3><p className="mt-1 text-sm leading-relaxed text-slate-300">{selected.photo.description}</p></section>
              )}
              {selected.photo?.aiDescription && (
                <section className="mt-5 rounded-2xl border border-violet-400/20 bg-violet-400/5 p-4">
                  <h3 className="text-xs font-medium text-violet-200">デモ写真分析の説明</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-300">{selected.photo.aiDescription}</p>
                </section>
              )}

              {selected.answers?.yesNo && Object.keys(selected.answers.yesNo).length > 0 && (
                <section className="mt-6">
                  <h3 className="text-sm font-medium text-white">簡単な質問への回答</h3>
                  <dl className="mt-2 space-y-2">
                    {YES_NO_QUESTIONS.filter((q) => selected.answers?.yesNo?.[q.id]).map((q) => (
                      <div key={q.id} className="flex justify-between gap-4 text-sm"><dt className="text-slate-400">{q.label}</dt><dd className="shrink-0 text-slate-100">{{ yes: 'はい', no: 'いいえ', unknown: '分からない' }[selected.answers!.yesNo![q.id]]}</dd></div>
                    ))}
                  </dl>
                </section>
              )}

              {(selected.answers?.choices?.length || selected.answers?.otherChoice) && (
                <section className="mt-6">
                  <h3 className="text-sm font-medium text-white">印象に残ったこと</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[...(selected.answers.choices ?? []), selected.answers.otherChoice].filter(Boolean).map((item, index) => (
                      <span key={`${item}-${index}`} className="rounded-full bg-violet-400/10 px-3 py-1 text-xs text-violet-100 ring-1 ring-violet-300/25">{item}</span>
                    ))}
                  </div>
                </section>
              )}

              {selected.answers?.followUps && Object.keys(selected.answers.followUps).length > 0 && (
                <section className="mt-6">
                  <h3 className="text-sm font-medium text-white">追加質問への回答</h3>
                  <dl className="mt-2 space-y-2">
                    {Object.entries(selected.answers.followUps).map(([key, value]) => (
                      <div key={key} className="text-sm"><dt className="text-slate-500">{FOLLOW_UP_QUESTIONS.find((q) => q.id === key)?.label ?? key}</dt><dd className="text-slate-200">{value}</dd></div>
                    ))}
                  </dl>
                </section>
              )}

              {selected.ratings && RATING_LABELS.some(([key]) => selected.ratings?.[key]) && (
                <section className="mt-6">
                  <h3 className="text-sm font-medium text-white">5段階評価</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {RATING_LABELS.filter(([key]) => selected.ratings?.[key]).map(([key, label]) => (
                      <p key={key} className="rounded-xl bg-white/[0.03] px-3 py-2 text-xs text-slate-300">{label}：{selected.ratings?.[key]} / 5</p>
                    ))}
                  </div>
                </section>
              )}

              <div className="mt-7 flex flex-wrap gap-3">
                <button onClick={() => { closeDetail(); props.onEdit(selected); }} className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-400"><Pencil size={15} /> 編集する</button>
                <button
                  onClick={() => {
                    if (window.confirm(`「${experienceTitle(selected)}」を削除しますか？直後なら「元に戻す」で戻せます。`)) {
                      if (props.onDelete(selected.id)) closeDetail();
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-400/10 px-4 py-2.5 text-sm text-rose-100 ring-1 ring-rose-300/25 hover:bg-rose-400/20"
                >
                  <Trash2 size={15} /> 削除する
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
