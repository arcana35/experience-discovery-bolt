import { useMemo, useState } from 'react';
import type { AnalysisResult, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import EvidenceLinks from '@/components/EvidenceLinks';
import { KIND_LABEL, experienceTitle } from '@/lib/experienceUtils';
import { Minus, Network, Plus, RotateCcw, X } from 'lucide-react';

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

export default function ConnectionMap(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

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
    </div>
  );
}
