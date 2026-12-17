import type { AnalysisSignals, Experience } from '@/types/analysis';
import { experienceTitle } from '@/lib/experienceUtils';
import { CalendarRange, HeartPulse, Sparkles, Tags } from 'lucide-react';

interface SignalOverviewProps {
  experiences: Experience[];
  signals: AnalysisSignals;
  compact?: boolean;
}

function valenceLabel(value: number | null): string {
  if (value === null) return '推定材料なし';
  if (value >= 0.35) return '前向き寄り';
  if (value <= -0.35) return 'つらい寄り';
  return '中立寄り';
}

function trendText(trend: string): string {
  const labels: Record<string, string> = {
    increasing: '最近増えている',
    stable: '同じくらい',
    decreasing: '最近減っている',
    new: '新しく現れた',
    resolved: '最近は記録なし',
    'insufficient-data': '判断材料は少なめ',
  };
  return labels[trend] ?? trend;
}

export default function SignalOverview({
  experiences,
  signals,
  compact = false,
}: SignalOverviewProps) {
  const byId = new Map(experiences.map((experience) => [experience.id, experience]));
  const timeTopics = Array.isArray(signals.timeTopics) ? signals.timeTopics : [];
  const novelty = (Array.isArray(signals.novelty) ? signals.novelty : [])
    .filter((signal) => byId.has(signal.experienceId) && Number.isFinite(signal.noveltyScore));
  const topics = Array.isArray(signals.topics) ? signals.topics : [];
  const risingTopics = timeTopics
    .filter((signal) => ['increasing', 'new'].includes(signal.trend))
    .slice(0, 3);
  const shownTopics =
    risingTopics.length > 0 ? risingTopics : timeTopics.slice(0, 3);
  const emotionBuckets = (Array.isArray(signals.monthly) ? signals.monthly : [])
    .filter((bucket) => Number.isFinite(bucket.count))
    .slice(-6);
  const maxBucketCount = Math.max(1, ...emotionBuckets.map((bucket) => bucket.count));

  if (experiences.length === 0) return null;

  const summaryParts = [
    shownTopics[0] ? `最近の話題：${shownTopics[0].label}` : null,
    novelty.length > 0 ? `いつもと違う経験 ${novelty.length}件` : null,
    topics.length > 0 ? `話題のまとまり ${topics.length}件` : null,
  ].filter(Boolean);

  return (
    <section aria-label="分析シグナル" className={compact ? 'mt-6' : 'mb-6'}>
      <details className="group rounded-3xl border border-white/5 bg-white/[0.02] px-5 py-4">
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300 marker:text-slate-500">
          <span className="font-medium text-white">分析の手がかり</span>
          <span className="text-xs text-slate-500">{summaryParts.join(' ・ ') || '材料はまだ少なめです'}</span>
          <span className="ml-auto rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-400 ring-1 ring-white/10">
            {signals.embedding?.source === 'embedding'
              ? 'Embedding'
              : signals.embedding?.source === 'fallback'
                ? '軽量判定'
                : '軽量シグナル'}
          </span>
        </summary>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          感情・話題・時間・新しさは発見候補の推定材料です。判定ではありません。
        </p>
        <div className="mt-4">
      <div className={`grid gap-4 ${compact ? 'lg:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-4'}`}>
        <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium text-white">
            <CalendarRange size={16} className="text-cyan-300" />
            最近の話題
          </h3>
          {shownTopics.length > 0 ? (
            <ul className="mt-4 space-y-3">
              {shownTopics.map((signal) => (
                <li key={signal.topicId} className="rounded-2xl bg-white/[0.03] px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-100">{signal.label}</span>
                    <span className="text-[11px] text-cyan-200">{trendText(signal.trend)}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    直近30日 {signal.recentCount}件／前30日 {signal.previousCount}件・継続 {signal.durationDays}日
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-slate-500">
              話題を作る材料がまだ少なめです。
            </p>
          )}
        </article>

        <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium text-white">
            <Sparkles size={16} className="text-violet-300" />
            いつもと違う経験
          </h3>
          {novelty.length > 0 ? (
            <ul className="mt-4 space-y-3">
              {novelty.slice(0, compact ? 2 : 3).map((signal) => {
                const experience = byId.get(signal.experienceId);
                if (!experience) return null;
                return (
                  <li key={signal.experienceId} className="rounded-2xl bg-violet-400/5 px-3 py-2.5 ring-1 ring-violet-300/10">
                    <p className="line-clamp-2 text-sm leading-relaxed text-slate-100">
                      {experienceTitle(experience)}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                      新しさ {signal.noveltyScore.toFixed(2)}・{signal.reasons[0]}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-slate-500">
              まだ目立って違う経験は見つかっていません。経験が増えると比べやすくなります。
            </p>
          )}
        </article>

        <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium text-white">
            <HeartPulse size={16} className="text-rose-300" />
            感情の流れ
          </h3>
          {emotionBuckets.length > 0 ? (
            <div className="mt-4 space-y-3">
              {emotionBuckets.map((bucket) => (
                <div key={bucket.startAt}>
                  <div className="flex items-center justify-between gap-3 text-[11px]">
                    <span className="text-slate-400">{bucket.label}</span>
                    <span className="text-slate-500">
                      {bucket.count}件・{valenceLabel(bucket.averageValence)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/5">
                    <div
                      className={`h-full rounded-full ${
                        (bucket.averageValence ?? 0) >= 0.35
                          ? 'bg-emerald-400/70'
                          : (bucket.averageValence ?? 0) <= -0.35
                            ? 'bg-rose-400/70'
                            : 'bg-sky-400/60'
                      }`}
                      style={{ width: `${Math.max(12, (bucket.count / maxBucketCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
              <p className="text-[11px] leading-relaxed text-slate-600">
                評価と文章中の手がかりからの推定です。
              </p>
            </div>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-slate-500">
              日付のある経験が増えると、月ごとの流れを表示します。
            </p>
          )}
        </article>

        {!compact && (
          <article className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
            <h3 className="flex items-center gap-2 text-sm font-medium text-white">
              <Tags size={16} className="text-amber-300" />
              話題のまとまり
            </h3>
            {topics.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {topics.slice(0, 4).map((topic) => (
                  <li key={topic.id} className="rounded-2xl bg-white/[0.03] px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm text-slate-100">{topic.label}</span>
                      <span className="text-[11px] text-slate-500">{Array.isArray(topic.experienceIds) ? topic.experienceIds.filter((id) => byId.has(id)).length : 0}件</span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                      {(Array.isArray(topic.keywords) ? topic.keywords.slice(0, 5).join('・') : '') || 'カテゴリ中心'}
                      {typeof topic.averageSimilarity === 'number'
                        ? `・平均の意味の近さ ${topic.averageSimilarity.toFixed(2)}`
                        : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm leading-relaxed text-slate-500">
                話題を作る材料がまだ少なめです。
              </p>
            )}
          </article>
        )}
      </div>
        </div>
      </details>
    </section>
  );
}
