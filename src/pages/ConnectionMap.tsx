import { useMemo, useState } from 'react';
import type { AnalysisResult, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import EvidenceLinks from '@/components/EvidenceLinks';
import { KIND_LABEL, experienceTitle } from '@/lib/experienceUtils';
import { Minus, Network, Plus, RotateCcw, ScatterChart, X } from 'lucide-react';

interface Props {
  experiences: Experience[];
  result: AnalysisResult | null;
  onGoAnalysis: () => void;
}

type NodeKind = 'experience' | 'discovery' | 'idea';
interface MapNode {
  id: string;
  label: string;
  detail: string;
  kind: NodeKind;
  x: number;
  y: number;
  evidenceIds: string[];
}

const KIND_CLASS: Record<NodeKind, string> = {
  experience: 'border-sky-300/50 bg-[#12203a] text-sky-100 shadow-[0_0_16px_rgba(56,189,248,.25)]',
  discovery: 'border-fuchsia-300/60 bg-fuchsia-500/20 text-fuchsia-50 shadow-[0_0_20px_rgba(232,121,249,.45)]',
  idea: 'border-amber-300/60 bg-amber-400/20 text-amber-50 shadow-[0_0_20px_rgba(251,191,36,.35)]',
};

const KIND_NAME: Record<NodeKind, string> = {
  experience: '経験',
  discovery: '発見・傾向',
  idea: 'アイデア',
};

const TOPIC_COLORS = [
  '#38bdf8', '#e879f9', '#fbbf24', '#34d399', '#a78bfa',
  '#fb7185', '#22d3ee', '#facc15', '#4ade80', '#f472b6',
];

export default function ConnectionMap(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<'map' | 'space'>('map');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);

  const nodes = useMemo<MapNode[]>(() => {
    const experienceNodes = props.experiences.slice(0, 10).map((experience, index, all) => {
      const angle = (index / Math.max(all.length, 1)) * Math.PI * 2 - Math.PI / 2;
      return {
        id: `experience:${experience.id}`,
        label: experienceTitle(experience),
        detail: experience.body || experience.photo?.description || '写真の記録',
        kind: 'experience' as const,
        x: 50 + 39 * Math.cos(angle),
        y: 50 + 38 * Math.sin(angle),
        evidenceIds: [experience.id],
      };
    });
    const discoveryNodes = (props.result?.discoveries ?? []).slice(0, 6).map((discovery, index, all) => {
      const angle = (index / Math.max(all.length, 1)) * Math.PI * 2 + 0.45;
      return {
        id: `discovery:${discovery.id ?? index}`,
        label: `${discovery.kind ? `${KIND_LABEL[discovery.kind] ?? ''}：` : ''}${discovery.title}`,
        detail: discovery.description,
        kind: 'discovery' as const,
        x: 50 + 21 * Math.cos(angle),
        y: 50 + 20 * Math.sin(angle),
        evidenceIds: discovery.evidenceExperienceIds,
      };
    });
    const ideaNodes = (props.result?.ideas ?? []).slice(0, 3).map((idea, index) => ({
      id: `idea:${idea.id ?? index}`,
      label: idea.title,
      detail: idea.summary,
      kind: 'idea' as const,
      x: 24 + index * 26,
      y: index === 1 ? 88 : 82,
      evidenceIds: idea.evidenceExperienceIds ?? [],
    }));
    return [...discoveryNodes, ...ideaNodes, ...experienceNodes];
  }, [props.experiences, props.result]);

  const edges = useMemo(() => {
    const byExperience = new Map(
      nodes.filter((node) => node.kind === 'experience').map((node) => [node.evidenceIds[0], node]),
    );
    const evidenceEdges = nodes
      .filter((node) => node.kind !== 'experience')
      .flatMap((node) =>
        node.evidenceIds
          .map((experienceId) => byExperience.get(experienceId))
          .filter((target): target is MapNode => Boolean(target))
          .map((target) => ({
            from: node,
            to: target,
            kind: 'evidence' as const,
            similarity: undefined as number | undefined,
            relation: undefined as string | undefined,
          })),
      );
    const semanticPairs = props.result?.signals?.embedding?.source === 'embedding'
      ? [
          ...(props.result.signals.embedding.closePairs ?? []),
          ...(props.result.signals.embedding.distantPairs ?? []),
          ...(props.result.signals.embedding.contrastPairs ?? []),
        ]
      : [];
    const seen = new Set<string>();
    const semanticEdges = semanticPairs.flatMap((pair) => {
      const key = [pair.aExperienceId, pair.bExperienceId].sort().join('::');
      if (seen.has(key)) return [];
      seen.add(key);
      const from = byExperience.get(pair.aExperienceId);
      const to = byExperience.get(pair.bExperienceId);
      if (!from || !to) return [];
      return [{
        from,
        to,
        kind: 'semantic' as const,
        similarity: pair.similarity,
        relation: pair.relation,
      }];
    });
    return [...semanticEdges, ...evidenceEdges];
  }, [nodes, props.result]);

  const selected = nodes.find((node) => node.id === selectedId) ?? null;
  const selectedEvidence = selected
    ? props.experiences
        .filter((experience) => selected.evidenceIds.includes(experience.id))
        .map((experience) => ({ id: experience.id, title: experienceTitle(experience) }))
    : [];
  const selectedRelated = selected?.kind === 'experience'
    ? (props.result?.signals?.embedding?.relatedByExperience[selected.evidenceIds[0]] ?? [])
        .map((related) => {
          const experience = props.experiences.find((item) => item.id === related.experienceId);
          return experience
            ? { id: experience.id, title: experienceTitle(experience), similarity: related.similarity }
            : null;
        })
        .filter((item): item is { id: string; title: string; similarity: number } => Boolean(item))
    : [];

  const embedding = props.result?.signals?.embedding;
  const projection = embedding?.source === 'embedding' ? embedding.projection ?? [] : [];
  const topics = props.result?.signals?.topics ?? [];
  const topicColor = (topicId?: string) => {
    const index = topics.findIndex((topic) => topic.id === topicId);
    return TOPIC_COLORS[(index < 0 ? 0 : index) % TOPIC_COLORS.length];
  };
  const selectedPoint = projection.find((point) => point.experienceId === selectedPointId) ?? null;
  const selectedPointExperience = selectedPoint
    ? props.experiences.find((experience) => experience.id === selectedPoint.experienceId)
    : null;
  const selectedPointRelated = selectedPoint
    ? (embedding?.relatedByExperience[selectedPoint.experienceId] ?? [])
        .map((related) => {
          const experience = props.experiences.find((item) => item.id === related.experienceId);
          return experience
            ? { id: experience.id, title: experienceTitle(experience), similarity: related.similarity }
            : null;
        })
        .filter((item): item is { id: string; title: string; similarity: number } => Boolean(item))
    : [];

  return (
    <div>
      <PageHeader
        icon={<Network size={20} />}
        title="つながりマップ"
        subtitle="経験、発見・傾向、アイデアのつながりを見渡します。経験同士の青い線は意味の近さで、太いほど近い組み合わせです。"
        action={
          <div className="flex items-center gap-1.5" aria-label="マップの拡大縮小">
            <button onClick={() => setZoom((value) => Math.max(0.75, value - 0.15))} className="rounded-lg bg-white/5 p-2 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="縮小する"><Minus size={16} /></button>
            <span className="w-12 text-center text-xs text-slate-400">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((value) => Math.min(1.6, value + 0.15))} className="rounded-lg bg-white/5 p-2 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="拡大する"><Plus size={16} /></button>
            <button onClick={() => setZoom(1)} className="rounded-lg bg-white/5 p-2 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="元の大きさに戻す"><RotateCcw size={16} /></button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-3 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-sky-300" /> 経験</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-fuchsia-300" /> 発見・傾向</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-300" /> アイデア</span>
        {props.result?.signals?.embedding?.source === 'embedding' && (
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-6 rounded bg-sky-300" /> 経験同士の意味の近さ（数字は類似度）</span>
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="マップ表示の切り替え">
        <button
          role="tab"
          aria-selected={view === 'map'}
          onClick={() => setView('map')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm ring-1 transition ${view === 'map' ? 'bg-fuchsia-400/15 text-fuchsia-100 ring-fuchsia-300/40' : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'}`}
        >
          <Network size={16} /> つながり
        </button>
        <button
          role="tab"
          aria-selected={view === 'space'}
          onClick={() => setView('space')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm ring-1 transition ${view === 'space' ? 'bg-sky-400/15 text-sky-100 ring-sky-300/40' : 'bg-white/5 text-slate-300 ring-white/10 hover:bg-white/10'}`}
        >
          <ScatterChart size={16} /> 意味空間（ベクトル）
        </button>
      </div>

      {view === 'space' ? (
        <section className="rounded-3xl border border-white/5 bg-[#0b0b1a] p-5 sm:p-6" aria-label="意味空間">
          <h2 className="text-base font-medium text-white">意味の配置（2次元射影）</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-400">
            経験ベクトルをPCAで2次元へ射影した散布図です。点が近いほど意味が近い経験で、色は話題クラスターを表します。縦軸・横軸自体に固定した意味はないため、軸の名前で性格や能力を判断しないでください。
          </p>
          {projection.length === 0 ? (
            <div className="mt-6 rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-10 text-center">
              <ScatterChart className="mx-auto mb-3 text-sky-300/50" size={28} />
              <p className="mx-auto max-w-xl text-sm leading-relaxed text-slate-400">
                {embedding?.source === 'fallback'
                  ? 'Embeddingを使えなかったため、意味空間は表示できません。現在の話題分けはカテゴリ・キーワードによる代替判定です。通信できる環境で分析を再実行してください。'
                  : 'まだベクトルが計算されていません。発見画面で分析を実行すると、経験の意味の配置がここに現れます。'}
              </p>
              <button onClick={props.onGoAnalysis} className="mt-4 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-400">
                発見で分析する
              </button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_320px]">
                <div className="relative overflow-hidden rounded-3xl border border-white/5 bg-[#081225]">
                  <svg viewBox="0 0 100 100" className="block aspect-square w-full sm:aspect-[4/3]" role="img" aria-label="経験ベクトルの散布図">
                    {[20, 40, 60, 80].map((value) => (
                      <g key={value} stroke="rgba(148,163,184,.14)" strokeWidth="0.25">
                        <line x1={value} y1="4" x2={value} y2="96" />
                        <line x1="4" y1={value} x2="96" y2={value} />
                      </g>
                    ))}
                    <line x1="50" y1="4" x2="50" y2="96" stroke="rgba(148,163,184,.3)" strokeWidth="0.35" />
                    <line x1="4" y1="50" x2="96" y2="50" stroke="rgba(148,163,184,.3)" strokeWidth="0.35" />
                    {projection.map((point) => {
                      const experience = props.experiences.find((item) => item.id === point.experienceId);
                      if (!experience) return null;
                      const cx = 50 + point.x * 42;
                      const cy = 50 - point.y * 42;
                      const selected = selectedPointId === point.experienceId;
                      return (
                        <g key={point.experienceId}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={selected ? 3.4 : 2.4}
                            fill={topicColor(point.topicId)}
                            fillOpacity={selected ? 1 : 0.82}
                            stroke={selected ? '#ffffff' : 'rgba(255,255,255,.35)'}
                            strokeWidth={selected ? 0.7 : 0.3}
                            className="cursor-pointer transition-all hover:opacity-100"
                            onClick={() => setSelectedPointId(point.experienceId)}
                          >
                            <title>{experienceTitle(experience)}</title>
                          </circle>
                          <text
                            x={cx}
                            y={cy - 3.8}
                            fill="#cbd5e1"
                            fontSize="2.4"
                            textAnchor="middle"
                            paintOrder="stroke"
                            stroke="#081225"
                            strokeWidth="0.55"
                            className="pointer-events-none"
                          >
                            {experienceTitle(experience).slice(0, 14)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                  <p className="border-t border-white/5 px-4 py-3 text-[11px] leading-relaxed text-slate-500">
                    点をクリックすると経験の詳細と、意味が近い経験を表示します。距離は射影後の目安で、元のベクトルの類似度とは完全には一致しません。
                  </p>
                </div>
                <aside>
                  {selectedPointExperience ? (
                    <div className="rounded-3xl border border-sky-400/20 bg-[#0d1730] p-5">
                      <span className="inline-flex items-center gap-2 text-[11px] font-medium text-sky-200">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: topicColor(selectedPoint?.topicId) }} />
                        {topics.find((topic) => topic.id === selectedPoint?.topicId)?.label ?? '話題クラスター未分類'}
                      </span>
                      <h3 className="mt-2 text-sm font-medium leading-relaxed text-white">{experienceTitle(selectedPointExperience)}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-300">
                        {selectedPointExperience.body || selectedPointExperience.photo?.description || '写真の記録'}
                      </p>
                      {selectedPointRelated.length > 0 && (
                        <div className="mt-4 rounded-2xl bg-sky-400/5 p-3 ring-1 ring-sky-300/10">
                          <p className="text-xs font-medium text-sky-100">意味が近い経験</p>
                          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                            {selectedPointRelated.map((related) => (
                              <li key={related.id}>
                                <button onClick={() => setSelectedPointId(related.id)} className="flex w-full justify-between gap-3 text-left hover:text-white">
                                  <span className="line-clamp-1">{related.title}</span>
                                  <span className="shrink-0 text-sky-200">{related.similarity.toFixed(2)}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 text-[11px] text-slate-500">類似度は発見の正しさではありません。</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
                      <ScatterChart className="mx-auto mb-3 text-sky-300/50" size={24} />
                      <p className="text-sm leading-relaxed text-slate-400">点を選ぶと、経験の詳細と近い経験がここに表示されます。</p>
                    </div>
                  )}
                  {topics.length > 0 && (
                    <div className="mt-4 rounded-3xl border border-white/5 bg-white/[0.02] p-5">
                      <p className="text-xs font-medium text-slate-300">話題クラスター</p>
                      <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-400">
                        {topics.map((topic) => (
                          <li key={topic.id} className="flex items-start gap-2">
                            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: topicColor(topic.id) }} />
                            <span>{topic.label}（{topic.experienceIds.length}件）</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </aside>
              </div>
            </>
          )}
        </section>
      ) : (
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="relative min-h-[480px] overflow-auto rounded-3xl border border-white/5 bg-[#0b0b1a] sm:min-h-[560px]">
          <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-fuchsia-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-violet-500/15 blur-3xl" />
          {nodes.length === 0 ? (
            <div className="relative flex min-h-[480px] flex-col items-center justify-center p-8 text-center">
              <Network className="mb-3 text-fuchsia-300/50" size={30} />
              <p className="text-sm leading-relaxed text-slate-400">経験を記録して分析すると、ここにつながりが現れます。</p>
              <button onClick={props.onGoAnalysis} className="mt-4 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">発見へ進む</button>
            </div>
          ) : (
            <div
              className="relative h-[560px] min-w-[640px] origin-center transition-transform duration-300"
              style={{ transform: `scale(${zoom})` }}
            >
              <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="map-line" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#e879f9" stopOpacity="0.75" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.3" />
                  </linearGradient>
                </defs>
                {edges.map((edge, index) => {
                  const similarity = edge.similarity ?? 0;
                  const strokeWidth = edge.kind === 'semantic'
                    ? 0.12 + Math.max(0, similarity) * 0.55
                    : 0.22;
                  return (
                    <g key={`${edge.kind}-${edge.from.id}-${edge.to.id}-${index}`}>
                      <line
                        x1={edge.from.x}
                        y1={edge.from.y}
                        x2={edge.to.x}
                        y2={edge.to.y}
                        stroke={edge.kind === 'semantic' ? '#38bdf8' : 'url(#map-line)'}
                        strokeWidth={strokeWidth}
                        strokeOpacity={edge.kind === 'semantic' ? 0.35 + Math.max(0, similarity) * 0.55 : 0.65}
                        strokeDasharray={edge.relation === 'distant' ? '1 1' : edge.relation === 'contrast' ? '2 0.7' : undefined}
                      />
                      {edge.kind === 'semantic' && typeof edge.similarity === 'number' && (
                        <text
                          x={(edge.from.x + edge.to.x) / 2}
                          y={(edge.from.y + edge.to.y) / 2}
                          fill="#bae6fd"
                          fontSize="2.1"
                          textAnchor="middle"
                          paintOrder="stroke"
                          stroke="#0b0b1a"
                          strokeWidth="0.45"
                        >
                          {edge.similarity.toFixed(2)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
              {nodes.map((node) => (
                <button
                  key={node.id}
                  onClick={() => setSelectedId(node.id)}
                  style={{ left: `${node.x}%`, top: `${node.y}%` }}
                  className={`absolute max-w-[150px] -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-2 text-[10px] font-medium leading-tight backdrop-blur-sm transition hover:scale-110 sm:text-xs ${KIND_CLASS[node.kind]} ${selected?.id === node.id ? 'scale-110 ring-2 ring-white/70' : ''}`}
                >
                  <span className="line-clamp-3">{node.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <aside>
          {selected ? (
            <div className="rounded-3xl border border-fuchsia-400/20 bg-[#141021] p-5">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-medium text-fuchsia-200">{KIND_NAME[selected.kind]}</span>
                  <h2 className="mt-1 text-sm font-medium leading-relaxed text-white">{selected.label}</h2>
                </div>
                <button onClick={() => setSelectedId(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="詳細を閉じる"><X size={16} /></button>
              </div>
              <p className="text-sm leading-relaxed text-slate-300">{selected.detail}</p>
              {selectedRelated.length > 0 && (
                <div className="mt-4 rounded-2xl bg-sky-400/5 p-3 ring-1 ring-sky-300/10">
                  <p className="text-xs font-medium text-sky-100">意味が近い経験</p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                    {selectedRelated.map((related) => (
                      <li key={related.id} className="flex justify-between gap-3">
                        <span className="line-clamp-1">{related.title}</span>
                        <span className="shrink-0 text-sky-200">{related.similarity.toFixed(2)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-slate-500">類似度は発見の正しさではありません。</p>
                </div>
              )}
              {selectedEvidence.length > 0 ? (
                <EvidenceLinks evidence={selectedEvidence} />
              ) : (
                <p className="mt-4 text-xs text-slate-500">関連する経験はまだありません。</p>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
              <Network className="mx-auto mb-3 text-fuchsia-300/50" size={24} />
              <p className="text-sm leading-relaxed text-slate-400">丸を選ぶと、詳細と関連する経験がここに表示されます。</p>
              {!props.result && <p className="mt-3 text-xs leading-relaxed text-slate-500">分析前は経験だけが表示されます。発見とアイデアは分析後に加わります。</p>}
            </div>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}
