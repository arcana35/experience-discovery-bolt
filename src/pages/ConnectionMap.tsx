import { useMemo, useState } from 'react';
import type { AnalysisResult, Experience } from '@/types/analysis';
import EvidenceLinks from '@/components/EvidenceLinks';
import { KIND_LABEL, experienceTitle } from '@/lib/experienceUtils';
import { Minus, Network, Plus, RotateCcw, ScatterChart, X } from 'lucide-react';

interface Props {
  // 'space' はベクトル散布図（意味空間）、'map' は経験・発見・アイデアの関係図。
  // サイドバーでは別項目として扱い、このコンポーネントは表示だけを共有する。
  mode: 'map' | 'space';
  experiences: Experience[];
  result: AnalysisResult | null;
  onGoAnalysis: () => void;
  onGoMap: () => void;
  onGoSpace: () => void;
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

// 発光やグラデーションは使わず、種類ごとに抑えた単色で区別する。
const KIND_CLASS: Record<NodeKind, string> = {
  experience: 'border-sky-400/40 bg-[#10233f] text-sky-100',
  discovery: 'border-violet-300/40 bg-[#1d1830] text-violet-100',
  idea: 'border-amber-300/40 bg-[#241d10] text-amber-100',
};

const KIND_NAME: Record<NodeKind, string> = {
  experience: '経験',
  discovery: '発見・傾向',
  idea: 'アイデア',
};

const TOPIC_COLORS = [
  '#38bdf8', '#a78bfa', '#fbbf24', '#34d399', '#f472b6',
  '#94a3b8', '#22d3ee', '#facc15', '#4ade80', '#fb7185',
];

export default function ConnectionMap(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const view = props.mode;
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
  const closePairs = (embedding?.closePairs ?? [])
    .map((pair) => {
      const a = props.experiences.find((item) => item.id === pair.aExperienceId);
      const b = props.experiences.find((item) => item.id === pair.bExperienceId);
      return a && b
        ? { key: `${pair.aExperienceId}-${pair.bExperienceId}`, a, b, similarity: pair.similarity }
        : null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 6);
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
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-white">
          {view === 'space' ? <ScatterChart size={19} className="text-sky-300" /> : <Network size={19} className="text-sky-300" />}
          {view === 'space' ? '意味空間' : 'つながりマップ'}
        </h1>
        <p className="text-xs text-slate-500">
          {view === 'space' ? '近い点ほど、意味が近い経験です。' : '経験・発見・アイデアの関係図です。'}
        </p>
        {view === 'map' && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-400" /> 経験</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-violet-300" /> 発見</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-300" /> アイデア</span>
          </div>
        )}
        <div className="ml-auto flex items-center gap-3">
          <button
            onClick={view === 'space' ? props.onGoMap : props.onGoSpace}
            className="text-xs text-sky-300 hover:text-sky-200"
          >
            {view === 'space' ? 'つながりマップへ' : '意味空間へ'}
          </button>
          {view === 'map' && (
            <div className="flex items-center gap-1" aria-label="マップの拡大縮小">
              <button onClick={() => setZoom((value) => Math.max(0.75, value - 0.15))} className="rounded-lg bg-white/5 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="縮小する"><Minus size={15} /></button>
              <span className="w-10 text-center text-[11px] text-slate-500">{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((value) => Math.min(1.6, value + 0.15))} className="rounded-lg bg-white/5 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="拡大する"><Plus size={15} /></button>
              <button onClick={() => setZoom(1)} className="rounded-lg bg-white/5 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="元の大きさに戻す"><RotateCcw size={15} /></button>
            </div>
          )}
        </div>
      </div>

      {view === 'space' ? (
        <section aria-label="意味空間">
          {projection.length === 0 ? (
            <div className="flex min-h-[520px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#0a1428] p-10 text-center">
              <ScatterChart className="mb-3 text-sky-300/50" size={28} />
              <p className="max-w-xl text-sm leading-relaxed text-slate-400">
                {embedding?.source === 'fallback'
                  ? 'Embeddingを使えなかったため表示できません。分析を再実行してください。'
                  : '分析を実行すると、ここに経験の配置が現れます。'}
              </p>
              <button onClick={props.onGoAnalysis} className="mt-4 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-400">
                発見で分析する
              </button>
            </div>
          ) : (
            <>
              <div className="relative h-[calc(100vh-210px)] min-h-[520px] overflow-hidden rounded-2xl border border-white/5 bg-[#0a1428]">
                <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet" className="block h-full w-full" role="img" aria-label="経験ベクトルの散布図">
                  {[32, 64, 96, 128].map((value) => (
                    <line key={`v-${value}`} x1={value} y1="4" x2={value} y2="96" stroke="rgba(148,163,184,.10)" strokeWidth="0.25" />
                  ))}
                  {[25, 50, 75].map((value) => (
                    <line key={`h-${value}`} x1="4" y1={value} x2="156" y2={value} stroke="rgba(148,163,184,.10)" strokeWidth="0.25" />
                  ))}
                  <line x1="80" y1="4" x2="80" y2="96" stroke="rgba(148,163,184,.22)" strokeWidth="0.3" />
                  {projection.map((point) => {
                    const experience = props.experiences.find((item) => item.id === point.experienceId);
                    if (!experience) return null;
                    const cx = 80 + point.x * 68;
                    const cy = 50 - point.y * 42;
                    const selected = selectedPointId === point.experienceId;
                    return (
                      <g key={point.experienceId}>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={selected ? 2.2 : 1.6}
                          fill={topicColor(point.topicId)}
                          fillOpacity={selected ? 1 : 0.85}
                          stroke={selected ? '#ffffff' : 'rgba(255,255,255,.35)'}
                          strokeWidth={selected ? 0.5 : 0.25}
                          className="cursor-pointer"
                          onClick={() => setSelectedPointId(point.experienceId)}
                        >
                          <title>{experienceTitle(experience)}</title>
                        </circle>
                        <text
                          x={cx}
                          y={cy - 2.8}
                          fill="#cbd5e1"
                          fontSize="2.1"
                          textAnchor="middle"
                          paintOrder="stroke"
                          stroke="#0a1428"
                          strokeWidth="0.5"
                          className="pointer-events-none"
                        >
                          {experienceTitle(experience).slice(0, 16)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <p className="absolute bottom-3 left-4 text-[11px] text-slate-500">
                  色＝話題のまとまり。軸に固定した意味はなく、距離は目安です。
                </p>
              </div>

              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-white/5 bg-[#0a1428] p-4">
                  <h2 className="text-xs font-medium text-slate-300">選んだ経験</h2>
                  {selectedPointExperience ? (
                    <>
                      <p className="mt-2 inline-flex items-center gap-2 text-[11px] text-slate-400">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: topicColor(selectedPoint?.topicId) }} />
                        {topics.find((topic) => topic.id === selectedPoint?.topicId)?.label ?? '未分類'}
                      </p>
                      <h3 className="mt-1 text-sm font-medium leading-relaxed text-white">{experienceTitle(selectedPointExperience)}</h3>
                      <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-400">
                        {selectedPointExperience.body || selectedPointExperience.photo?.description || '写真の記録'}
                      </p>
                      {selectedPointRelated.length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs text-slate-300">
                          {selectedPointRelated.map((related) => (
                            <li key={related.id}>
                              <button onClick={() => setSelectedPointId(related.id)} className="flex w-full justify-between gap-3 text-left hover:text-white">
                                <span className="line-clamp-1">{related.title}</span>
                                <span className="shrink-0 text-sky-300">{related.similarity.toFixed(2)}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">点を選ぶと、ここに詳細が出ます。</p>
                  )}
                </div>

                <div className="rounded-2xl border border-white/5 bg-[#0a1428] p-4">
                  <h2 className="text-xs font-medium text-slate-300">意味に近いまとまり</h2>
                  {closePairs.length > 0 ? (
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-400">
                      {closePairs.map((pair) => (
                        <li key={pair.key} className="flex justify-between gap-3">
                          <span className="line-clamp-1">
                            {experienceTitle(pair.a)} ↔ {experienceTitle(pair.b)}
                          </span>
                          <span className="shrink-0 text-sky-300">{pair.similarity.toFixed(2)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">近いペアはまだありません。</p>
                  )}
                </div>

                <div className="rounded-2xl border border-white/5 bg-[#0a1428] p-4">
                  <h2 className="text-xs font-medium text-slate-300">話題クラスター</h2>
                  {topics.length > 0 ? (
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-400">
                      {topics.map((topic) => (
                        <li key={topic.id} className="flex items-start gap-2">
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: topicColor(topic.id) }} />
                          <span>{topic.label}（{topic.experienceIds.length}件）</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">クラスターはまだありません。</p>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      ) : (
        <section aria-label="つながりマップ">
          <div className="relative h-[calc(100vh-190px)] min-h-[560px] overflow-hidden rounded-2xl border border-white/5 bg-[#0a1428]">
            {nodes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <Network className="mb-3 text-slate-500" size={30} />
                <p className="text-sm leading-relaxed text-slate-400">経験を記録して分析すると、ここにつながりが現れます。</p>
                <button onClick={props.onGoAnalysis} className="mt-4 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">発見へ進む</button>
              </div>
            ) : (
              <div
                className="relative h-full w-full origin-center transition-transform duration-300"
                style={{ transform: `scale(${zoom})` }}
              >
                <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {edges.map((edge, index) => {
                    const similarity = edge.similarity ?? 0;
                    const strokeWidth = edge.kind === 'semantic'
                      ? 0.08 + Math.max(0, similarity) * 0.35
                      : 0.14;
                    return (
                      <g key={`${edge.kind}-${edge.from.id}-${edge.to.id}-${index}`}>
                        <line
                          x1={edge.from.x}
                          y1={edge.from.y}
                          x2={edge.to.x}
                          y2={edge.to.y}
                          stroke={edge.kind === 'semantic' ? '#38bdf8' : '#64748b'}
                          strokeWidth={strokeWidth}
                          strokeOpacity={edge.kind === 'semantic' ? 0.25 + Math.max(0, similarity) * 0.45 : 0.45}
                          strokeDasharray={edge.relation === 'distant' ? '1 1' : edge.relation === 'contrast' ? '2 0.7' : undefined}
                        />
                        {edge.kind === 'semantic' && typeof edge.similarity === 'number' && (
                          <text
                            x={(edge.from.x + edge.to.x) / 2}
                            y={(edge.from.y + edge.to.y) / 2}
                            fill="#94a3b8"
                            fontSize="1.8"
                            textAnchor="middle"
                            paintOrder="stroke"
                            stroke="#0a1428"
                            strokeWidth="0.4"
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
                    className={`absolute max-w-[160px] -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-1.5 text-[10px] font-medium leading-tight transition hover:scale-105 sm:text-xs ${KIND_CLASS[node.kind]} ${selected?.id === node.id ? 'scale-105 ring-2 ring-white/70' : ''}`}
                  >
                    <span className="line-clamp-2">{node.label}</span>
                  </button>
                ))}
              </div>
            )}

            {selected ? (
              <aside className="absolute right-4 top-4 max-h-[calc(100%-2rem)] w-[min(320px,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#0d1730] p-4 shadow-xl shadow-black/30">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-medium text-slate-400">{KIND_NAME[selected.kind]}</span>
                    <h2 className="mt-0.5 text-sm font-medium leading-relaxed text-white">{selected.label}</h2>
                  </div>
                  <button onClick={() => setSelectedId(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="詳細を閉じる"><X size={16} /></button>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">{selected.detail}</p>
                {selectedRelated.length > 0 && (
                  <div className="mt-3 border-t border-white/5 pt-3">
                    <p className="text-xs font-medium text-slate-200">意味が近い経験</p>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-400">
                      {selectedRelated.map((related) => (
                        <li key={related.id} className="flex justify-between gap-3">
                          <span className="line-clamp-1">{related.title}</span>
                          <span className="shrink-0 text-sky-300">{related.similarity.toFixed(2)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {selectedEvidence.length > 0 && <EvidenceLinks evidence={selectedEvidence} />}
              </aside>
            ) : (
              nodes.length > 0 && (
                <p className="absolute bottom-3 left-4 text-[11px] text-slate-500">丸を選ぶと詳細が出ます。</p>
              )
            )}
          </div>
        </section>
      )}
    </div>
  );
}
