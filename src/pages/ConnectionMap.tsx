import { useState } from 'react';
import type { AnalysisResult, Discovery, Experience } from '@/types/analysis';
import PageHeader from '@/components/PageHeader';
import EvidenceLinks from '@/components/EvidenceLinks';
import { Network, X } from 'lucide-react';

interface ConnectionMapProps {
  experiences: Experience[];
  result: AnalysisResult | null;
}

interface MapNode {
  id: string;
  label: string;
  kind: 'experience' | 'interest' | 'strength' | 'value';
  x: number;
  y: number;
  evidenceIds?: string[];
}

export default function ConnectionMap({ experiences, result }: ConnectionMapProps) {
  const [selected, setSelected] = useState<MapNode | null>(null);

  // 静的配置: 経験ノードを円状に、中央に興味・強み・価値観ノードを置く
  const experienceNodes: MapNode[] = experiences.slice(0, 8).map((e, i, arr) => {
    const angle = (i / Math.max(arr.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return {
      id: e.id,
      label: e.title.length > 18 ? `${e.title.slice(0, 18)}…` : e.title,
      kind: 'experience',
      x: 50 + 38 * Math.cos(angle),
      y: 50 + 36 * Math.sin(angle),
    };
  });

  const hubNodes: MapNode[] = [
    {
      id: 'hub-interest',
      label: (result?.discoveries.find((d) => d.kind === 'interest')?.title.slice(0, 14) ?? '興味') + '…',
      kind: 'interest',
      x: 50,
      y: 26,
      evidenceIds: result?.discoveries.find((d) => d.kind === 'interest')
        ?.evidenceExperienceIds,
    },
    {
      id: 'hub-strength',
      label: (result?.discoveries.find((d) => d.kind === 'strength')?.title.slice(0, 14) ?? '強み') + '…',
      kind: 'strength',
      x: 30,
      y: 60,
      evidenceIds: result?.discoveries.find((d) => d.kind === 'strength')
        ?.evidenceExperienceIds,
    },
    {
      id: 'hub-value',
      label: '価値観: 自分から場を作る',
      kind: 'value',
      x: 70,
      y: 62,
      evidenceIds: result?.discoveries.find((d) => d.kind === 'behavior')
        ?.evidenceExperienceIds,
    },
  ];

  const allNodes = [...hubNodes, ...experienceNodes];

  const selectedEvidence = selected
    ? experiences.filter((e) =>
        selected.kind === 'experience'
          ? e.id === selected.id
          : selected.evidenceIds?.includes(e.id),
      )
    : [];

  const nodeColor = (kind: MapNode['kind']) => {
    switch (kind) {
      case 'interest':
        return 'border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-100 shadow-[0_0_18px_rgba(232,121,249,0.5)]';
      case 'strength':
        return 'border-pink-400/60 bg-pink-500/20 text-pink-100 shadow-[0_0_18px_rgba(244,114,182,0.5)]';
      case 'value':
        return 'border-violet-400/60 bg-violet-500/20 text-violet-100 shadow-[0_0_18px_rgba(167,139,250,0.5)]';
      default:
        return 'border-sky-300/40 bg-[#12203a] text-sky-100 hover:border-sky-300/80';
    }
  };

  return (
    <div>
      <PageHeader
        icon={<Network size={20} />}
        title="Connection Map"
        subtitle="経験・興味・能力・価値観をつなげて見渡します。ノードを選ぶと関連する経験が表示されます。"
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        {/* Map */}
        <div className="relative rounded-2xl border border-white/5 bg-[#0b0b1a] overflow-hidden min-h-[420px] sm:min-h-[520px]">
          {/* glow background (Connection Map限定の紫・ピンク表現) */}
          <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-fuchsia-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-violet-500/15 blur-3xl" />

          <div className="relative h-full w-full" style={{ minHeight: 'inherit' }}>
            <svg
              className="absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              {allNodes
                .filter((n) => n.kind !== 'experience')
                .flatMap((hub) =>
                  experienceNodes.map((e) => (
                    <line
                      key={`${hub.id}-${e.id}`}
                      x1={hub.x}
                      y1={hub.y}
                      x2={e.x}
                      y2={e.y}
                      stroke="url(#lineGrad)"
                      strokeWidth="0.25"
                      strokeOpacity="0.5"
                    />
                  )),
                )}
              <defs>
                <linearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#e879f9" stopOpacity="0.7" />
                  <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.25" />
                </linearGradient>
              </defs>
            </svg>

            {allNodes.map((n) => (
              <button
                key={n.id}
                onClick={() => setSelected(n)}
                style={{ left: `${n.x}%`, top: `${n.y}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-2 text-[10px] sm:text-xs font-medium backdrop-blur-sm transition-all hover:scale-110 ${
                  nodeColor(n.kind)
                } ${selected?.id === n.id ? 'ring-2 ring-white/60 scale-110' : ''} max-w-[140px] leading-tight`}
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>

        {/* Detail panel */}
        <div>
          {selected ? (
            <div className="rounded-2xl border border-fuchsia-400/20 bg-[#141021] p-5">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <span className="text-[11px] uppercase tracking-wide text-fuchsia-300/80">
                    {selected.kind === 'experience'
                      ? '経験'
                      : selected.kind === 'interest'
                        ? '興味'
                        : selected.kind === 'strength'
                          ? '能力'
                          : '価値観'}
                  </span>
                  <h3 className="mt-1 text-sm font-medium text-white leading-relaxed">
                    {selected.label}
                  </h3>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
                  aria-label="閉じる"
                >
                  <X size={16} />
                </button>
              </div>
              {selectedEvidence.length > 0 ? (
                <EvidenceLinks
                  evidence={selectedEvidence.map((e) => ({
                    id: e.id,
                    title: e.title,
                  }))}
                />
              ) : (
                <p className="text-xs text-slate-500">
                  関連する経験はまだありません。
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
              <Network className="mx-auto text-fuchsia-300/50 mb-3" size={24} />
              <p className="text-sm text-slate-400 leading-relaxed">
                ノードを選ぶと、
                <br />
                関連する経験がここに表示されます。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
