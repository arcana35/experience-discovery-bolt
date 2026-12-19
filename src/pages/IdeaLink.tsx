import { useMemo, useState } from 'react';
import type { Experience } from '@/types/analysis';
import type { IdeaLinkRelation, IdeaLinkResult } from '@/types/ideaLink';
import {
  IDEA_LINK_SAMPLE_EXPERIENCES,
  PAST_IDEAS,
} from '@/data/ideaLinkSamples';
import { analyzeExperienceIdeaLinks } from '@/services/ideaLinkService';
import { sectionLines } from '@/lib/formatModelOutput';
import { formatDate } from '@/lib/experienceUtils';
import {
  ArrowRight,
  History,
  Link2,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

interface Props {
  onGoIdeas: () => void;
}

type NodeId = string; // 'I1' | 'I2' | 'I3' | 'new'

interface SampleRow {
  key: string;
  title: string;
  body: string;
  date: string;
  category: string;
}

const SAMPLE_ROWS: SampleRow[] = IDEA_LINK_SAMPLE_EXPERIENCES.map(
  (sample, index) => ({ key: `link-sample-${index + 1}`, ...sample }),
);

/** グラフのノード配置（viewBox 100x100）。中央上に新しいアイデア、下に昔のアイデア3つ */
const NODE_POSITIONS: Record<NodeId, { x: number; y: number }> = {
  new: { x: 50, y: 26 },
  I1: { x: 22, y: 72 },
  I2: { x: 50, y: 84 },
  I3: { x: 78, y: 72 },
};

const REASON_LINE_COLOR: Record<string, string> = {
  共通する傾向: '#38bdf8',
  価値観: '#34d399',
  状況: '#fbbf24',
};

const REASON_BADGE_CLASS: Record<string, string> = {
  共通する傾向: 'bg-sky-400/15 text-sky-100 ring-sky-300/40',
  価値観: 'bg-emerald-400/15 text-emerald-100 ring-emerald-300/40',
  状況: 'bg-amber-400/15 text-amber-100 ring-amber-300/40',
};

function relationOf(
  relations: IdeaLinkRelation[],
  pastIdeaId: NodeId,
): IdeaLinkRelation | undefined {
  return relations.find((relation) => relation.pastIdeaId === pastIdeaId);
}

export default function IdeaLink({ onGoIdeas }: Props) {
  const [samples, setSamples] = useState<SampleRow[]>([]);
  const [selectedSampleKey, setSelectedSampleKey] = useState<string>(
    SAMPLE_ROWS[1]?.key ?? SAMPLE_ROWS[0].key,
  );
  const [result, setResult] = useState<IdeaLinkResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<NodeId | null>(null);

  const loadSamples = () => {
    setSamples(SAMPLE_ROWS);
    setSelectedSampleKey(SAMPLE_ROWS[1]?.key ?? SAMPLE_ROWS[0].key);
  };

  const selectedSample =
    samples.find((row) => row.key === selectedSampleKey) ?? null;

  const runAnalysis = async () => {
    if (!selectedSample) return;
    setAnalyzing(true);
    setError(null);
    try {
      const experience: Experience = {
        id: selectedSample.key,
        title: selectedSample.title,
        body: selectedSample.body,
        date: selectedSample.date,
        category: selectedSample.category,
        createdAt: new Date().toISOString(),
      };
      // 学習データに合わせ、分析対象を先頭に最近の体験を最大4件まで送る
      const recentExperiences: Experience[] = [selectedSample, ...samples.filter((sample) => sample.key !== selectedSample.key).sort((a, b) => b.date.localeCompare(a.date))].slice(0, 4).map((sample) => ({ id: sample.key, title: sample.title, body: sample.body, date: sample.date, category: sample.category, createdAt: new Date().toISOString() })); const next = await analyzeExperienceIdeaLinks({ experience, experiences: recentExperiences });
      setResult(next);
      setSelectedNodeId('new');
    } catch {
      setError('分析に失敗しました。もう一度お試しください。');
    } finally {
      setAnalyzing(false);
    }
  };

  const pastIdeaNodes = result?.pastIdeas ?? PAST_IDEAS;

  const selectedDetail = useMemo(() => {
    if (!selectedNodeId) return null;
    if (result && selectedNodeId === 'new') {
      return {
        id: 'NEW',
        title: result.newIdea.title,
        description: result.newIdea.description,
        tags: result.newIdea.tags,
        relation: null as IdeaLinkRelation | null,
      };
    }
    const pastIdea = pastIdeaNodes.find((item) => item.id === selectedNodeId);
    if (!pastIdea) return null;
    return {
      id: pastIdea.id,
      title: pastIdea.title,
      description: pastIdea.description,
      tags: pastIdea.tags,
      relation: result
        ? relationOf(result.relations, pastIdea.id) ?? null
        : null,
    };
  }, [result, selectedNodeId, pastIdeaNodes]);

  const renderSection = (heading: string, body: string) => (
    <section className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
      <h3 className="text-sm font-semibold text-sky-200">{heading}</h3>
      <div className="mt-2 space-y-1.5">
        {sectionLines(body).map((line, index) => (
          <p
            key={index}
            className="text-sm leading-relaxed text-slate-300"
          >
            {line}
          </p>
        ))}
      </div>
    </section>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-white">
          <History size={19} className="text-sky-300" />
          昔のアイデアとのリンク
        </h1>
        <p className="text-xs text-slate-500">
          選んだ体験から新しいアイデアを作り、昔のアイデアとのつながりを確かめます。
        </p>
      </div>

      {/* 昔のアイデア3件。分析前からノードとして表示する */}
      <section className="rounded-3xl border border-white/10 bg-[#0d1730] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-white">昔のアイデア（保存済みサンプル）</h2>
          <button
            onClick={loadSamples}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-sky-400"
          >
            <Upload size={15} /> 体験サンプルを読み込む（8件）
          </button>
        </div>
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {pastIdeaNodes.map((pastIdea) => {
            const relation = result
              ? relationOf(result.relations, pastIdea.id)
              : undefined;
            return (
              <li
                key={pastIdea.id}
                className={`rounded-2xl border p-4 transition ${
                  relation?.related
                    ? 'border-sky-300/25 bg-sky-400/5'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <p className="text-[11px] font-semibold text-sky-300">{pastIdea.id}</p>
                <p className="mt-1 text-sm font-medium leading-snug text-white">{pastIdea.title}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{pastIdea.description}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {pastIdea.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 ring-1 ring-white/10"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {result && !relation?.related && (
                  <span className="mt-2 inline-block rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] text-slate-300 ring-1 ring-slate-400/30">
                    関係なし
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {samples.length > 0 && (
        <section className="mt-5 rounded-3xl border border-white/10 bg-[#0d1730] p-5 sm:p-6">
          <h2 className="text-sm font-medium text-white">読み込んだ体験サンプル（分析する体験を選ぶ）</h2>
          <p className="mt-1 text-xs text-slate-500">
            この画面の中だけの一覧です。既存の記録データには追加・変更しません。
          </p>
          <ul className="mt-4 divide-y divide-white/5">
            {samples.map((row) => (
              <li key={row.key}>
                <label className="flex cursor-pointer items-start gap-3 py-2.5">
                  <input
                    type="radio"
                    name="idea-link-sample"
                    checked={selectedSampleKey === row.key}
                    onChange={() => setSelectedSampleKey(row.key)}
                    className="mt-1 h-4 w-4 shrink-0 accent-sky-500"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-slate-200">{row.title}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      {formatDate(row.date)} ・ {row.category}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              onClick={() => void runAnalysis()}
              disabled={analyzing || !selectedSample}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-400/15 px-4 py-2.5 text-sm font-medium text-violet-100 ring-1 ring-violet-300/30 transition hover:bg-violet-400/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {analyzing ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Sparkles size={15} />
              )}
              {analyzing ? '分析しています…' : '分析する'}
            </button>
            {selectedSample && (
              <p className="min-w-0 truncate text-xs text-slate-500">
                選択中: {selectedSample.title}
              </p>
            )}
          </div>
          {error && (
            <p className="mt-3 text-sm text-rose-200" aria-live="polite">
              {error}
            </p>
          )}
        </section>
      )}

      {result && (
        <section className="mt-5 rounded-3xl border border-white/10 bg-[#0d1730] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-medium text-white">
              <Link2 size={15} className="text-sky-300" /> つながりの全体図
            </h2>
            {result.source !== 'model' && (<span className="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[10px] text-amber-200 ring-1 ring-amber-300/25">
              モック応答
            </span>)}
          </div>

          {/* つながりマップと同じベクトル描画: viewBox 100x100 のSVGで線と
              理由ラベルを描き、ノードは絶対配置のピル型ボタンで重ねる。 */}
          <div className="relative mt-4 h-[420px] w-full overflow-hidden rounded-2xl border border-white/5 bg-[#0a1428] sm:h-[480px]">
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {result.relations
                .filter((relation) => relation.related)
                .map((relation) => {
                  const from = NODE_POSITIONS.new;
                  const to = NODE_POSITIONS[relation.pastIdeaId];
                  const midX = (from.x + to.x) / 2;
                  const midY = (from.y + to.y) / 2;
                  return (
                    <g key={relation.pastIdeaId}>
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke={REASON_LINE_COLOR[relation.reasonLabel ?? ''] ?? '#38bdf8'}
                        strokeWidth="0.35"
                        strokeOpacity="0.7"
                      />
                      <text
                        x={midX}
                        y={midY}
                        fill="#e2e8f0"
                        fontSize="2.6"
                        textAnchor="middle"
                        paintOrder="stroke"
                        stroke="#0a1428"
                        strokeWidth="0.7"
                      >
                        {relation.reasonLabel}
                      </text>
                    </g>
                  );
                })}
            </svg>

            {(
              [
                { id: 'new' as NodeId, title: result.newIdea.title, isNew: true },
                ...pastIdeaNodes.map((pastIdea) => ({
                  id: pastIdea.id as NodeId,
                  title: pastIdea.title,
                  isNew: false,
                })),
              ]
            ).map((node) => {
              const position = NODE_POSITIONS[node.id];
              const relation = node.isNew
                ? undefined
                : relationOf(result.relations, node.id);
              const related = node.isNew || relation?.related === true;
              const selected = selectedNodeId === node.id;
              return (
                <button
                  key={node.id}
                  onClick={() => setSelectedNodeId(node.id)}
                  style={{ left: `${position.x}%`, top: `${position.y}%` }}
                  className={`absolute w-32 -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-1.5 text-[10px] font-medium leading-tight transition hover:scale-105 sm:w-40 sm:text-xs ${
                    node.isNew
                      ? 'border-violet-300/40 bg-[#1d1830] text-violet-100'
                      : 'border-sky-400/40 bg-[#10233f] text-sky-100'
                  } ${selected ? 'scale-105 ring-2 ring-white/70' : ''} ${
                    related ? '' : 'opacity-60'
                  }`}
                  aria-pressed={selected}
                >
                  <span className="line-clamp-2">
                    <span className="mr-1 font-semibold text-[9px] sm:text-[10px]">
                      {node.isNew ? 'NEW' : node.id}
                    </span>
                    {node.title}
                  </span>
                  {!node.isNew && !related && (
                    <span className="mt-0.5 inline-block rounded-full bg-slate-500/20 px-1.5 py-0.5 text-[9px] text-slate-300 ring-1 ring-slate-400/30">
                      関係なし
                    </span>
                  )}
                </button>
              );
            })}

            {selectedDetail ? (
              <aside className="absolute right-3 top-3 max-h-[calc(100%-1.5rem)] w-[min(320px,calc(100%-1.5rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1730] p-4 shadow-xl shadow-black/30">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-medium text-slate-400">
                      {selectedDetail.id === 'NEW' ? '新しいアイデア' : '昔のアイデア'}
                    </span>
                    <p className="mt-0.5 text-sm font-medium leading-relaxed text-white">
                      {selectedDetail.title}
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedNodeId(null)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
                    aria-label="詳細を閉じる"
                  >
                    <X size={16} />
                  </button>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">{selectedDetail.description}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {selectedDetail.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-slate-300 ring-1 ring-white/10"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {selectedDetail.relation ? (
                  <p className="mt-3 rounded-xl bg-white/[0.04] px-3 py-2 text-xs leading-relaxed text-slate-200">
                    <span
                      className={`mr-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] ring-1 ${REASON_BADGE_CLASS[selectedDetail.relation.reasonLabel ?? ''] ?? ''}`}
                    >
                      {selectedDetail.relation.reasonLabel}
                    </span>
                    {selectedDetail.relation.reason}
                  </p>
                ) : selectedDetail.id !== 'NEW' ? (
                  <p className="mt-3 rounded-xl bg-white/[0.04] px-3 py-2 text-xs leading-relaxed text-slate-400">
                    昔のアイデアとの明確なつながりは見つかりませんでした（関係なし）。
                  </p>
                ) : null}
              </aside>
            ) : (
              <p className="pointer-events-none absolute bottom-3 left-4 text-[11px] text-slate-500">
                丸を選ぶと詳細が出ます。
              </p>
            )}
          </div>
        </section>
      )}

      {result && (
        <section className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white">分析結果</h2>
            {result.source !== 'model' && (<span className="text-[10px] text-amber-200/80">モック応答</span>)}
          </div>
          {result.formattedOk ? (
            <>
              {renderSection('新しい体験から見えたこと', result.sections.insight)}
              <section className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
                <h3 className="text-sm font-semibold text-sky-200">昔のアイデアとの関係</h3>
                <ul className="mt-2 space-y-2">
                  {result.pastIdeas.map((pastIdea) => {
                    const relation = relationOf(result.relations, pastIdea.id);
                    return (
                      <li
                        key={pastIdea.id}
                        className="rounded-xl bg-white/[0.04] px-3 py-2 text-sm leading-relaxed text-slate-300"
                      >
                        <span className="font-medium text-slate-100">{pastIdea.id}: </span>
                        {relation?.related ? (
                          <>
                            <span
                              className={`mr-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] ring-1 ${REASON_BADGE_CLASS[relation.reasonLabel ?? ''] ?? ''}`}
                            >
                              {relation.reasonLabel}
                            </span>
                            {relation.reason}
                          </>
                        ) : (
                          <span className="text-slate-400">関係なし</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
              {renderSection('発展した新しいアイデア', result.sections.developedIdea)}
              <section className="rounded-3xl border border-white/5 bg-white/[0.03] p-5">
                <h3 className="text-sm font-semibold text-sky-200">確信度と不確実性</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  確信度: <span className="font-semibold text-white">{result.confidenceLevel}</span>（{result.confidencePercent}%）
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">{result.uncertainty}</p>
              </section>
            </>
          ) : (
            <section className="rounded-3xl border border-amber-300/25 bg-amber-400/5 p-5">
              <p className="text-xs text-amber-200">
                見出しの整形ができなかったため、モデルの応答をそのまま表示しています。
              </p>
              <pre className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                {result.rawText}
              </pre>
            </section>
          )}
        </section>
      )}

      <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-white/5 bg-white/[0.03] p-5">
        <p className="text-sm text-slate-400">
          生まれたアイデアは、アイデア画面で保存や管理ができます。
        </p>
        <button
          onClick={onGoIdeas}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 transition hover:bg-white/10"
        >
          アイデア画面へ <ArrowRight size={15} />
        </button>
      </section>
    </div>
  );
}
