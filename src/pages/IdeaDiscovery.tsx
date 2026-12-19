import { useCallback, useState } from 'react';
import type {
  AnalysisResult,
  Experience,
  Idea,
  IdeaExpansion,
  IdeaFeedback,
  IdeaFeedbackReason,
  IdeaFeedbackVerdict,
  IdeaPreferenceProfile,
  IdeaStatus,
} from '@/types/analysis';
import {
  IDEA_DIRECTION_LABEL,
  IDEA_FEEDBACK_REASON_LABEL,
  ideaPreferenceScore,
} from '@/lib/ideaPreferences';
import type { IdeaState } from '@/services/experienceStorage';
import { ANALYSIS_FALLBACK_LABEL } from '@/lib/analysisFallback';
import PageHeader from '@/components/PageHeader';
import Card from '@/components/Card';
import EvidenceLinks from '@/components/EvidenceLinks';
import FlowSteps from '@/components/FlowSteps';
import useModalFocus from '@/hooks/useModalFocus';
import { experienceTitle } from '@/lib/experienceUtils';
import { expansionAsIdea } from '@/lib/ideaExpansion';
import { ArrowRight, Bookmark, Footprints, Heart, Lightbulb, RefreshCw, Sparkles, X } from 'lucide-react';

interface Props {
  experiences: Experience[];
  result: AnalysisResult | null;
  ideaStates: Record<string, IdeaState>;
  ideaFeedback: Record<string, IdeaFeedback>;
  ideaExpansions: Record<string, IdeaExpansion>;
  preferenceProfile: IdeaPreferenceProfile;
  onSetIdeaState: (ideaId: string, state: IdeaState) => void;
  onSetIdeaFeedback: (
    idea: Idea,
    ideaId: string,
    verdict: IdeaFeedbackVerdict | null,
    reasons: IdeaFeedbackReason[],
  ) => void;
  onExpandIdea: (idea: Idea, ideaId: string) => void;
  onRemoveExpansion: (ideaId: string) => void;
  onRegenerate: () => void;
  regenerating: boolean;
  onGoAnalysis: () => void;
  onSelectEvidence: (experienceId: string) => void;
}

const DIRECTION_LABEL = {
  practical: 'すぐ試せる',
  exploratory: '新しい分野を試す',
  unexpected: '意外な組み合わせ',
} as const;

const STATUSES: IdeaStatus[] = ['気になる', '挑戦予定', '実行中', '完了', '保留'];

const VERDICTS: Array<{ id: IdeaFeedbackVerdict; label: string }> = [
  { id: 'want', label: 'やってみたい' },
  { id: 'slightly-off', label: '少し違う' },
  { id: 'not-interested', label: '興味なし' },
];

const REASONS = Object.entries(IDEA_FEEDBACK_REASON_LABEL) as Array<
  [IdeaFeedbackReason, string]
>;

export default function IdeaDiscovery(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const result = props.result;

  const closeDetail = useCallback(() => setSelectedId(null), []);
  const { dialogRef, titleId, captureTrigger } = useModalFocus(selectedId !== null, closeDetail);

  if (!result || result.ideas.length === 0) {
    return (
      <div>
        <PageHeader icon={<Lightbulb size={20} />} title="アイデア" subtitle="発見から、次の一歩へ。" />
        <div className="nova-card border-dashed p-12 text-center">
          <p className="text-sm text-slate-400">
            {props.regenerating
              ? '分析しています。完了するとアイデアが出ます。'
              : props.experiences.length === 0
                ? 'まず経験を記録し、発見の分析を実行してください。'
                : `経験が${props.experiences.length}件あります。発見の分析を実行するとアイデアが出ます。`}
          </p>
          <button onClick={() => props.onGoAnalysis()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">発見へ <ArrowRight size={16} /></button>
        </div>
      </div>
    );
  }

  const selectedIndex = result.ideas.findIndex(
    (idea, index) => (idea.id ?? `idea-${index}`) === selectedId,
  );
  const selected = selectedIndex >= 0 ? result.ideas[selectedIndex] : null;

  const renderExpansion = (idea: Idea, ideaId: string) => {
    const expansion = props.ideaExpansions[ideaId];
    if (!expansion) {
      return (
        <button
          type="button"
          onClick={() => props.onExpandIdea(idea, ideaId)}
          className="nova-btn-primary mt-4 w-full py-3 font-semibold"
        >
          <Sparkles size={16} /> x²+1 で広げる
        </button>
      );
    }
    const expandedIdea = expansionAsIdea(expansion);
    const expansionState = props.ideaStates[expansion.id];
    const evidence = expansion.evidenceExperienceIds
      .map((id) => props.experiences.find((experience) => experience.id === id))
      .filter((experience): experience is Experience => Boolean(experience));
    return (
      <section className="nova-card nova-card-accent mt-4 p-5" aria-label="x²+1拡大版">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold tracking-wide text-sky-200">x²+1</p>
          <button type="button" onClick={() => props.onRemoveExpansion(ideaId)} className="text-[11px] text-slate-500 hover:text-slate-300">拡大版を削除</button>
        </div>
        <div className="mt-3">
          <p className="text-[11px] font-medium text-sky-300">x² 広げた案</p>
          <h3 className="mt-1 font-semibold leading-snug text-white">{expansion.expandedTitle}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{expansion.expandedSummary}</p>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">{expansion.expansionReason}</p>
        </div>
        <div className="mt-4 rounded-2xl bg-emerald-400/5 px-4 py-3 ring-1 ring-emerald-400/15">
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300"><Footprints size={13} /> +1 明日の一歩</p>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-100">{expansion.nextStep}</p>
        </div>
        <div className="mt-4">
          <EvidenceLinks
            evidence={evidence.map((experience) => ({ id: experience.id, title: experienceTitle(experience) }))}
            onSelect={props.onSelectEvidence}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={Boolean(expansionState?.saved)}
            onClick={() => props.onSetIdeaState(expansion.id, { saved: !expansionState?.saved, status: expansionState?.status ?? '気になる' })}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ring-1 transition ${expansionState?.saved ? 'bg-amber-400/20 text-amber-100 ring-amber-300/40' : 'bg-white/5 text-slate-300 ring-white/10 hover:text-white'}`}
          >
            <Bookmark size={14} /> {expansionState?.saved ? '保存済み' : '拡大版を保存'}
          </button>
          {VERDICTS.map((verdict) => {
            const selected = props.ideaFeedback[expansion.id]?.verdict === verdict.id;
            return (
              <button
                key={verdict.id}
                type="button"
                aria-pressed={selected}
                onClick={() => props.onSetIdeaFeedback(expandedIdea, expansion.id, selected ? null : verdict.id, props.ideaFeedback[expansion.id]?.reasons ?? [])}
                className={`rounded-xl px-3 py-2 text-xs ring-1 transition ${selected ? 'bg-white text-slate-950 ring-white' : 'bg-white/5 text-slate-300 ring-white/10 hover:text-white'}`}
              >
                {verdict.label}
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  const renderDetails = (idea: (typeof result.ideas)[number], index: number, detailed = false) => {
    const ideaId = idea.id ?? `idea-${index}`;
    const state = props.ideaStates[ideaId];
    const related = (idea.relatedDiscoveryIds ?? [])
      .map((id) => result.discoveries.find((discovery) => discovery.id === id))
      .filter((discovery): discovery is NonNullable<typeof discovery> => Boolean(discovery));
    const evidenceIds = new Set([
      ...(idea.evidenceExperienceIds ?? []),
      ...related.flatMap((discovery) => discovery.evidenceExperienceIds),
    ]);
    const evidence = [...evidenceIds]
      .map((id) => props.experiences.find((experience) => experience.id === id))
      .filter((experience): experience is Experience => Boolean(experience));

    return (
      <div className="mt-4 space-y-4 text-sm">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-emerald-300/80"><Footprints size={13} /> 最初の一歩</p>
          <p className="rounded-xl bg-emerald-400/5 px-4 py-3 leading-relaxed text-slate-200 ring-1 ring-emerald-400/15">{idea.firstStep}</p>
        </div>
        <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
            <Heart size={13} className="text-[var(--nova-accent)]" /> 反応
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {VERDICTS.map((verdict) => {
              const selected = props.ideaFeedback[ideaId]?.verdict === verdict.id;
              return (
                <button
                  key={verdict.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    props.onSetIdeaFeedback(
                      idea,
                      ideaId,
                      selected ? null : verdict.id,
                      props.ideaFeedback[ideaId]?.reasons ?? [],
                    )
                  }
                  className={`rounded-xl px-3 py-2 text-xs ring-1 transition ${
                    selected
                      ? 'bg-white text-slate-950 ring-white'
                      : 'bg-white/5 text-slate-300 ring-white/10 hover:text-white'
                  }`}
                >
                  {verdict.label}
                </button>
              );
            })}
          </div>
          {props.ideaFeedback[ideaId] && (
            <div className="mt-3">
              <p className="text-[11px] text-emerald-300/90" aria-live="polite">
                好みに記録しました。再生成すると反映されます（同じ反応をもう一度押すと取り消せます）。
              </p>
              <p className="mt-2 text-[11px] text-slate-500">理由（複数選べます）</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {REASONS.map(([reason, label]) => {
                  const current = props.ideaFeedback[ideaId];
                  const selected = current.reasons.includes(reason);
                  return (
                    <button
                      key={reason}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        props.onSetIdeaFeedback(
                          idea,
                          ideaId,
                          current.verdict,
                          selected
                            ? current.reasons.filter((item) => item !== reason)
                            : [...current.reasons, reason],
                        )
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] ring-1 transition ${
                        selected
                          ? 'bg-sky-400/20 text-sky-50 ring-sky-300/50'
                          : 'bg-white/5 text-slate-400 ring-white/10 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <details open={detailed || undefined}>
          <summary className="cursor-pointer text-xs font-medium text-sky-300 hover:text-sky-200">理由と根拠</summary>
          <div className="mt-3 space-y-4">
        <div>
          <p className="mb-1 text-xs font-medium text-sky-300/80">着想の根拠</p>
          <p className="leading-relaxed text-slate-400">{idea.reason}</p>
        </div>
        {idea.featureLabels?.length ? (
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-400">活用している特徴</p>
            <div className="flex flex-wrap gap-2">
              {idea.featureLabels.map((label) => <span key={label} className="rounded-full bg-white/[0.05] px-3 py-1 text-xs text-slate-200 ring-1 ring-white/10">{label}</span>)}
            </div>
          </div>
        ) : null}
        {related.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-400">関連する発見</p>
            <ul className="space-y-1.5">
              {related.map((discovery) => <li key={discovery.id ?? discovery.title} className="text-xs leading-relaxed text-slate-300"><span className="mr-1.5 text-slate-500">→</span>{discovery.title}</li>)}
            </ul>
          </div>
        )}
        <EvidenceLinks
          evidence={evidence.map((experience) => ({
            id: experience.id,
            title: experienceTitle(experience),
          }))}
          onSelect={props.onSelectEvidence}
        />
        {idea.preferenceNote && (
          <p className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-slate-300">
            好みの反映：{idea.preferenceNote}
          </p>
        )}
        <div className="border-t border-white/5 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() =>
                props.onSetIdeaState(ideaId, {
                  saved: !state?.saved,
                  status: state?.status ?? '気になる',
                })
              }
              aria-pressed={Boolean(state?.saved)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs ring-1 transition ${state?.saved ? 'bg-amber-400/20 text-amber-100 ring-amber-300/40' : 'bg-white/5 text-slate-300 ring-white/10 hover:text-white'}`}
            >
              <Bookmark size={14} /> {state?.saved ? '保存済み' : '保存する'}
            </button>
            {detailed && (
              <select
                value={state?.status ?? '気になる'}
                onChange={(event) =>
                  props.onSetIdeaState(ideaId, {
                    saved: true,
                    status: event.target.value as IdeaStatus,
                  })
                }
                className="rounded-xl border border-white/10 bg-[#101827] px-3 py-2 text-xs text-slate-200 focus:border-sky-400/60 focus:outline-none"
                aria-label="アイデアの状態"
              >
                {STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
            )}
            {!detailed && state?.saved && <span className="text-xs text-amber-200">状態：{state.status}</span>}
          </div>
        </div>
          </div>
        </details>
      </div>
    );
  };

  return (
    <div>
      <PageHeader
        icon={<Lightbulb size={20} />}
        title="アイデア"
        subtitle="x²+1で広げて、次の一歩まで。"
      />
      <FlowSteps current="idea" onDiscovery={props.onGoAnalysis} className="-mt-3 mb-5 text-xs" />
      <section className="nova-hero mb-5 px-5 py-5 sm:px-6" aria-label="x²+1機能">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-2xl font-semibold tracking-tight text-white">x²+1</span>
          <span className="text-xs text-sky-200">2026 = 45² + 1</span>
        </p>
        <p className="mt-1 text-sm text-slate-300">アイデアを広げて、明日できる一歩まで。</p>
        <p className="mt-1 text-xs text-slate-500">拡大案は現在デモ生成です。根拠の経験と好みの反応から決定的に作ります。</p>
      </section>
      {props.regenerating && (
        <p className="mb-4 rounded-2xl border border-sky-400/20 bg-sky-400/5 px-4 py-3 text-sm text-sky-100" aria-live="polite">
          再生成中です。前回のアイデアを表示しています。完了すると新しいアイデアに置き換わります。
        </p>
      )}
      {result.source !== 'api' && (
        <p className="mb-4 text-xs text-slate-500">
          デモ分析のアイデアです{result.fallbackReason ? `（${ANALYSIS_FALLBACK_LABEL[result.fallbackReason]}）` : ''}。
        </p>
      )}
      <section className="nova-card mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5" aria-label="最近の好み">
        <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-300">
          <Heart size={15} className="shrink-0 text-[var(--nova-accent)]" />
          <span className="line-clamp-2">{props.preferenceProfile.summary}</span>
        </p>
        <details className="w-full text-xs text-slate-400 sm:w-auto">
          <summary className="cursor-pointer text-slate-400 hover:text-slate-200">好みの内訳</summary>
          <div className="mt-2 flex max-w-xl flex-wrap gap-1.5">
            <span className="rounded-full bg-white/5 px-2.5 py-1 ring-1 ring-white/10">反応 {props.preferenceProfile.feedbackCount}件</span>
            {props.preferenceProfile.likedDirections
              .filter((item) => item.score > 0)
              .map((item) => (
                <span key={item.direction} className="rounded-full bg-white/[0.05] px-2.5 py-1 text-slate-200 ring-1 ring-white/10">
                  {IDEA_DIRECTION_LABEL[item.direction]}
                </span>
              ))}
            {props.preferenceProfile.likedLabels.map((item) => (
              <span key={item.label} className="rounded-full bg-white/[0.05] px-2.5 py-1 text-slate-200 ring-1 ring-white/10">
                {item.label}
              </span>
            ))}
            {props.preferenceProfile.preferredDifficulty && (
              <span className="rounded-full bg-sky-400/10 px-2.5 py-1 text-sky-100 ring-1 ring-sky-300/25">
                難易度：{props.preferenceProfile.preferredDifficulty}
              </span>
            )}
          </div>
        </details>
        <button
          type="button"
          onClick={() => props.onRegenerate()}
          disabled={props.regenerating}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-medium text-slate-950 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw size={14} className={props.regenerating ? 'animate-spin' : ''} />
          {props.regenerating ? '再生成中…' : props.preferenceProfile.feedbackCount > 0 ? '好みを反映して再生成' : 'アイデアを再生成'}
        </button>
      </section>
      <div className="grid gap-5 lg:grid-cols-2">
        {[...result.ideas]
          .map((idea, index) => ({ idea, index, score: ideaPreferenceScore(idea, props.preferenceProfile) }))
          .sort((a, b) => b.score - a.score || a.index - b.index)
          .map(({ idea, index, score }) => {
          const ideaId = idea.id ?? `idea-${index}`;
          const relatedTitles = (idea.relatedDiscoveryIds ?? [])
            .map((id) => result.discoveries.find((discovery) => discovery.id === id)?.title)
            .filter((title): title is string => Boolean(title));
          const evidenceCount = new Set([
            ...(idea.evidenceExperienceIds ?? []),
            ...(idea.relatedDiscoveryIds ?? []).flatMap(
              (id) =>
                result.discoveries.find((discovery) => discovery.id === id)
                  ?.evidenceExperienceIds ?? [],
            ),
          ]).size;
          return (
            <Card key={ideaId} className="flex flex-col p-6 sm:p-7">
              <div className="mb-3 flex flex-wrap gap-2">
                <span className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-200 ring-1 ring-white/10">
                  {idea.direction ? DIRECTION_LABEL[idea.direction] : `アイデア ${index + 1}`}
                </span>
                {idea.difficulty && <span className="rounded-md bg-slate-400/10 px-2 py-0.5 text-[11px] text-slate-300 ring-1 ring-slate-300/20">難易度：{idea.difficulty}</span>}
                {props.preferenceProfile.feedbackCount > 0 && (
                  <span className="rounded-md bg-sky-400/10 px-2 py-0.5 text-[11px] text-sky-100 ring-1 ring-sky-300/25">
                    好みとの合いやすさ {score >= 1.5 ? '高' : score <= -1.5 ? '低' : '中'}
                  </span>
                )}
              </div>
              <button onClick={(event) => { captureTrigger(event.currentTarget); setSelectedId(ideaId); }} className="text-left">
                <h2 className="text-lg font-semibold leading-snug text-white hover:text-sky-100">{idea.title}</h2>
              </button>
              <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-300">{idea.summary}</p>
              {(relatedTitles.length > 0 || evidenceCount > 0) && (
                <p className="mt-2 text-xs leading-relaxed text-slate-500">
                  つながり：
                  {relatedTitles.length > 0
                    ? `発見「${relatedTitles.slice(0, 2).join('」「')}」${relatedTitles.length > 2 ? `ほか${relatedTitles.length - 2}件` : ''}`
                    : '経験の根拠から'}
                  {evidenceCount > 0 && ` ・ 根拠の経験${evidenceCount}件`}
                </p>
              )}
              {renderExpansion(idea, ideaId)}
              {renderDetails(idea, index)}
              <button onClick={(event) => { captureTrigger(event.currentTarget); setSelectedId(ideaId); }} className="mt-4 inline-flex w-fit items-center gap-1 text-xs text-sky-300 hover:text-sky-200">詳細を開く <ArrowRight size={14} /></button>
            </Card>
          );
        })}
      </div>

      {selected && (
        <div ref={dialogRef} tabIndex={-1} className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm focus:outline-none sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={(event) => { if (event.target === event.currentTarget) closeDetail(); }}>
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#101827] p-5 shadow-2xl sm:rounded-3xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-emerald-300">{selected.direction ? DIRECTION_LABEL[selected.direction] : 'アイデア'}{selected.difficulty ? ` ・ 難易度：${selected.difficulty}` : ''}</p>
                <h2 id={titleId} className="mt-1 text-xl font-semibold leading-relaxed text-white">{selected.title}</h2>
              </div>
              <button autoFocus onClick={closeDetail} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="詳細を閉じる"><X size={18} /></button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{selected.summary}</p>
            {renderExpansion(selected, selected.id ?? `idea-${selectedIndex}`)}
            {renderDetails(selected, selectedIndex, true)}
          </div>
        </div>
      )}
    </div>
  );
}
