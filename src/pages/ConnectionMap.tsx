import { useMemo, useState } from 'react';
import type { AnalysisResult, Experience } from '@/types/analysis';
import EvidenceLinks from '@/components/EvidenceLinks';
import FlowSteps from '@/components/FlowSteps';
import { KIND_LABEL, experienceTitle } from '@/lib/experienceUtils';
import { Minus, Network, Plus, RotateCcw, ScatterChart, X } from 'lucide-react';

interface Props {
  // 'space' はベクトル散布図（意味空間）、'map' は経験・発見・アイデアの関係図。
  // サイドバーでは別項目として扱い、このコンポーネントは表示だけを共有する。
  mode: 'map' | 'space';
  experiences: Experience[];
  result: AnalysisResult | null;
  /** 表示中の分析結果へまだ反映されていない追加・編集・削除の件数。 */
  staleExperienceCount: number;
  showingPreviousResult: boolean;
  onGoAnalysis: () => void;
  onGoMap: () => void;
  onGoSpace: () => void;
  /** 選んだ経験の全文・写真・回答（経験一覧の詳細）を開く。 */
  onOpenExperience: (experienceId: string) => void;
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
  discovery: 'border-white/25 bg-[#162033] text-slate-100',
  idea: 'border-sky-300/50 bg-[#0d2a42] text-sky-50',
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


/* ---------- 重なり回避レイアウト ----------
 * 座標の意味（近い点ほど意味が近い）を壊さない範囲で、
 * 点同士の最小距離だけを確保し、ラベルは衝突の少ない候補位置へ置く。
 * 密集して置けないラベルは省略し、選択・ホバー時に表示する。
 */

interface Rect { x: number; y: number; w: number; h: number }

function rectOverlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function estimateLabelWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const char of text) {
    width += (char.codePointAt(0) ?? 0) > 0xff ? fontSize : fontSize * 0.55;
  }
  return width + 0.8;
}

interface ScatterLayoutPoint {
  experienceId: string;
  cx: number;
  cy: number;
  label: string;
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
  showLabel: boolean;
}

const SCATTER_FONT = 2.05;

// 同時に出す名前の上限。100件では重なり判定だけだと9割近くに名前が出て読めず、
// 配置計算も重くなる。周りに余裕のある点からこの件数まで出し、残りは
// ホバー・選択時に最前面へ1つだけ出す（点自体は全件表示する）。
const MAX_SCATTER_LABELS = 40;

function layoutScatter(
  points: Array<{ experienceId: string; x: number; y: number; title: string }>,
): ScatterLayoutPoint[] {
  // 元座標（viewBox 160x100）。重なった点だけ、元位置へ引き戻しながら少し離す。
  const placed = points.map((point, index) => {
    const baseX = 80 + point.x * 68;
    const baseY = 50 - point.y * 42;
    // 完全一致した点が永遠に重ならないよう、決定的な微小オフセットを入れる
    const angle = index * 2.399963;
    return {
      ...point,
      baseX,
      baseY,
      cx: baseX + Math.cos(angle) * 0.02,
      cy: baseY + Math.sin(angle) * 0.02,
    };
  });
  const MIN_DIST = 4.8;
  for (let iteration = 0; iteration < 90; iteration += 1) {
    for (const point of placed) {
      point.cx += (point.baseX - point.cx) * 0.07;
      point.cy += (point.baseY - point.cy) * 0.07;
    }
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i];
        const b = placed[j];
        let dx = b.cx - a.cx;
        let dy = b.cy - a.cy;
        let dist = Math.hypot(dx, dy);
        if (dist < 0.001) {
          dx = Math.cos(i * 2.399963 + j);
          dy = Math.sin(i * 2.399963 + j);
          dist = 0.001;
        }
        if (dist < MIN_DIST) {
          const push = ((MIN_DIST - dist) / dist) * 0.5;
          a.cx -= dx * push;
          a.cy -= dy * push;
          b.cx += dx * push;
          b.cy += dy * push;
        }
      }
    }
    for (const point of placed) {
      point.cx = Math.min(154, Math.max(6, point.cx));
      point.cy = Math.min(93, Math.max(7, point.cy));
    }
  }

  // ラベル配置: 周りに余裕のある点から置く。ホバー・選択中の点はここでは
  // 優先しない（触れるたびに全体を再計算しないため）。その名前は描画側で
  // 最前面に重ねて出す。
  const nearestDist = (index: number) =>
    Math.min(
      ...placed
        .filter((_, other) => other !== index)
        .map((other) => Math.hypot(other.cx - placed[index].cx, other.cy - placed[index].cy)),
      999,
    );
  const order = placed
    .map((point, index) => ({ point, index, nearest: nearestDist(index) }))
    .sort((a, b) => b.nearest - a.nearest);

  const candidates: Array<{ dx: number; dy: number; anchor: ScatterLayoutPoint['anchor'] }> = [
    { dx: 0, dy: -3.4, anchor: 'middle' },
    { dx: 0, dy: 4.8, anchor: 'middle' },
    { dx: 3.1, dy: 0.7, anchor: 'start' },
    { dx: -3.1, dy: 0.7, anchor: 'end' },
    { dx: 2.7, dy: -2.7, anchor: 'start' },
    { dx: -2.7, dy: -2.7, anchor: 'end' },
    { dx: 2.7, dy: 3.8, anchor: 'start' },
    { dx: -2.7, dy: 3.8, anchor: 'end' },
    { dx: 0, dy: -6.6, anchor: 'middle' },
    { dx: 0, dy: 8, anchor: 'middle' },
  ];

  const placedRects: Rect[] = [];
  const result = new Map<string, ScatterLayoutPoint>();
  for (const { point } of order) {
    const label = point.title.length > 12 ? `${point.title.slice(0, 12)}…` : point.title;
    if (placedRects.length >= MAX_SCATTER_LABELS) {
      // 上限に達したら候補位置の採点自体を省く。名前はホバー・選択時に出す。
      result.set(point.experienceId, {
        experienceId: point.experienceId,
        cx: point.cx,
        cy: point.cy,
        label,
        labelX: point.cx,
        labelY: point.cy,
        anchor: 'middle',
        showLabel: false,
      });
      continue;
    }
    const w = estimateLabelWidth(label, SCATTER_FONT);
    const h = SCATTER_FONT * 1.25;
    let best: { rect: Rect; x: number; y: number; anchor: ScatterLayoutPoint['anchor']; score: number } | null = null;
    candidates.forEach((candidate, candidateIndex) => {
      const x = point.cx + candidate.dx;
      const y = point.cy + candidate.dy;
      const rect: Rect = {
        x: candidate.anchor === 'middle' ? x - w / 2 : candidate.anchor === 'start' ? x : x - w,
        y: y - h * 0.8,
        w,
        h,
      };
      let score = candidateIndex * 0.12;
      for (const other of placedRects) score += rectOverlapArea(rect, other) * 6;
      for (const other of placed) {
        if (other.experienceId === point.experienceId) continue;
        score += rectOverlapArea(rect, { x: other.cx - 1.8, y: other.cy - 1.8, w: 3.6, h: 3.6 }) * 1.5;
      }
      if (rect.x < 1) score += (1 - rect.x) * 4;
      if (rect.x + rect.w > 159) score += (rect.x + rect.w - 159) * 4;
      if (rect.y < 1) score += (1 - rect.y) * 4;
      if (rect.y + rect.h > 99) score += (rect.y + rect.h - 99) * 4;
      if (!best || score < best.score) best = { rect, x, y, anchor: candidate.anchor, score };
    });
    const chosen = best as unknown as { rect: Rect; x: number; y: number; anchor: ScatterLayoutPoint['anchor']; score: number };
    const overlap = placedRects.reduce((sum, other) => sum + rectOverlapArea(chosen.rect, other), 0);
    // どう置いても大きく重なるラベルは省略する（選択・ホバー時は描画側で出す）
    const showLabel = overlap < w * h * 0.22;
    if (showLabel) placedRects.push(chosen.rect);
    result.set(point.experienceId, {
      experienceId: point.experienceId,
      cx: point.cx,
      cy: point.cy,
      label,
      labelX: chosen.x,
      labelY: chosen.y,
      anchor: chosen.anchor,
      showLabel,
    });
  }
  return placed.map((point) => result.get(point.experienceId) as ScatterLayoutPoint);
}

/** つながりマップのノード（ピル）同士が重ならないよう、元配置へ引き戻しながら離す */
function layoutMapNodes(nodes: MapNode[]): MapNode[] {
  const size = (node: MapNode) =>
    node.kind === 'discovery' ? { w: 19, h: 9.5 } : { w: 17, h: 8.5 };
  const placed = nodes.map((node, index) => ({
    ...node,
    baseX: node.x,
    baseY: node.y,
    // 完全一致したノードが離れられるよう決定的な微小オフセットを入れる
    x: node.x + Math.cos(index * 2.399963) * 0.05,
    y: node.y + Math.sin(index * 2.399963) * 0.05,
  }));
  for (let iteration = 0; iteration < 140; iteration += 1) {
    for (const node of placed) {
      node.x += (node.baseX - node.x) * 0.06;
      node.y += (node.baseY - node.y) * 0.06;
    }
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i];
        const b = placed[j];
        const sa = size(a);
        const sb = size(b);
        const overlapX = (sa.w + sb.w) / 2 - Math.abs(b.x - a.x);
        const overlapY = (sa.h + sb.h) / 2 - Math.abs(b.y - a.y);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapX < overlapY) {
            const push = (overlapX / 2) * Math.sign(b.x - a.x || 1);
            a.x -= push;
            b.x += push;
          } else {
            const push = (overlapY / 2) * Math.sign(b.y - a.y || 1);
            a.y -= push;
            b.y += push;
          }
        }
      }
    }
    for (const node of placed) {
      const { w, h } = size(node);
      node.x = Math.min(100 - w / 2, Math.max(w / 2, node.x));
      node.y = Math.min(100 - h / 2, Math.max(h / 2, node.y));
    }
  }
  return placed.map((node) => ({
    id: node.id,
    label: node.label,
    detail: node.detail,
    kind: node.kind,
    x: node.x,
    y: node.y,
    evidenceIds: node.evidenceIds,
  }));
}

export default function ConnectionMap(props: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const view = props.mode;
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [hoveredPointId, setHoveredPointId] = useState<string | null>(null);

  const rawNodes = useMemo<MapNode[]>(() => {
    const evidenceCounts = new Map<string, number>();
    [...(props.result?.discoveries ?? []), ...(props.result?.ideas ?? [])].forEach((item) => {
      (item.evidenceExperienceIds ?? []).forEach((id) => {
        evidenceCounts.set(id, (evidenceCounts.get(id) ?? 0) + 1);
      });
    });
    const visibleExperiences = [...props.experiences]
      .sort((a, b) =>
        (evidenceCounts.get(b.id) ?? 0) - (evidenceCounts.get(a.id) ?? 0) ||
        b.createdAt.localeCompare(a.createdAt),
      )
      .slice(0, 10);
    const experienceNodes = visibleExperiences.map((experience, index, all) => {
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
  const nodes = useMemo(() => layoutMapNodes(rawNodes), [rawNodes]);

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
  const projection = useMemo(
    () =>
      embedding?.source === 'embedding'
        ? (embedding.projection ?? []).filter((point) =>
            props.experiences.some(
              (experience) => experience.id === point.experienceId,
            ),
          )
        : [],
    [embedding, props.experiences],
  );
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

  // 配置は経験・分析結果が変わったときだけ計算する。ホバー・選択では
  // 再計算せず、下の activeLabel を重ねて出すだけにする（100件で
  // 1回約24msかかる計算が、点に触れるたび走るのを避ける）。
  const scatterLayout = useMemo(
    () =>
      layoutScatter(
        projection.flatMap((point) => {
          const experience = props.experiences.find((item) => item.id === point.experienceId);
          return experience
            ? [{ experienceId: point.experienceId, x: point.x, y: point.y, title: experienceTitle(experience) }]
            : [];
        }),
      ),
    [projection, props.experiences],
  );
  const scatterById = useMemo(
    () => new Map(scatterLayout.map((point) => [point.experienceId, point])),
    [scatterLayout],
  );
  const activePointId = hoveredPointId ?? selectedPointId;
  const activeLayout = activePointId ? scatterById.get(activePointId) ?? null : null;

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
        <FlowSteps current="space" onDiscovery={props.onGoAnalysis} className="text-xs" />
        {view === 'map' && props.experiences.length > 10 && (
          <span className="text-[11px] text-amber-200/80">根拠に使われた経験を優先して10件表示中（全{props.experiences.length}件）</span>
        )}
        {view === 'space' && projection.length > MAX_SCATTER_LABELS && (
          <span className="text-[11px] text-slate-500">点は全{projection.length}件、名前は読みやすさのため最大{MAX_SCATTER_LABELS}件まで表示中（点に触れると名前が出ます）</span>
        )}
        {view === 'map' && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-400" /> 経験</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-300" /> 発見</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-200" /> アイデア</span>
          </div>
        )}
        {/* 大きな表示を圧迫しないよう、未反映の注意はヘッダー内の小さな表示に留める。
            再分析中は下の「前回表示」案内があるため重ねない。 */}
        {props.result && !props.showingPreviousResult && props.staleExperienceCount > 0 && (
          <span
            className="inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-400/5 px-2.5 py-1 text-[11px] text-amber-100"
            aria-live="polite"
          >
            未反映の変更 {props.staleExperienceCount}件
            <button
              onClick={() => props.onGoAnalysis()}
              className="font-medium text-amber-200 underline decoration-amber-300/40 underline-offset-2 hover:text-white"
            >
              発見で再分析
            </button>
          </span>
        )}
        <div className="ml-auto flex items-center gap-3">
          <button
            onClick={() => (view === 'space' ? props.onGoMap() : props.onGoSpace())}
            className="text-xs text-sky-300 hover:text-sky-200"
          >
            {view === 'space' ? 'つながりマップへ' : '意味空間へ'}
          </button>
          {(
            <div className="flex items-center gap-1" aria-label="拡大縮小">
              <button onClick={() => setZoom((value) => Math.max(0.75, value - 0.15))} className="rounded-lg bg-white/5 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="縮小する"><Minus size={15} /></button>
              <span className="w-10 text-center text-[11px] text-slate-500">{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((value) => Math.min(1.6, value + 0.15))} className="rounded-lg bg-white/5 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="拡大する"><Plus size={15} /></button>
              <button onClick={() => setZoom(1)} className="rounded-lg bg-white/5 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-white/10" aria-label="元の大きさに戻す"><RotateCcw size={15} /></button>
            </div>
          )}
        </div>
      </div>

      {props.showingPreviousResult && (
        <p className="mb-3 rounded-2xl border border-sky-400/20 bg-sky-400/5 px-4 py-3 text-sm text-sky-100" aria-live="polite">
          再分析中です。前回の{view === 'space' ? '配置' : '関係'}を表示しています。完了すると新しい結果に置き換わります。
        </p>
      )}

      {view === 'space' ? (
        <section aria-label="意味空間">
          {projection.length === 0 ? (
            <div className="flex min-h-[520px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#0a1428] p-10 text-center">
              <ScatterChart className="mb-3 text-sky-300/50" size={28} />
              <p className="max-w-xl text-sm leading-relaxed text-slate-400">
                {props.experiences.length === 0
                  ? 'まだ経験がありません。経験を記録して分析すると、ここに配置が現れます。'
                  : embedding?.source === 'fallback'
                    ? 'Embeddingを使えなかったため表示できません。分析を再実行してください。'
                    : `経験が${props.experiences.length}件あります。分析を実行すると、ここに配置が現れます。`}
              </p>
              <button onClick={() => props.onGoAnalysis()} className="mt-4 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-400">
                発見で分析する
              </button>
            </div>
          ) : (
            <>
              <div className="relative h-[calc(100dvh-230px)] min-h-[420px] overflow-x-auto overflow-y-hidden rounded-2xl border border-white/5 bg-[#0a1428] sm:min-h-[520px]">
                <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid meet" className="block h-full min-w-[720px] sm:min-w-0 sm:w-full" role="img" aria-label="経験ベクトルの散布図。スマートフォンでは横にスクロールできます">
                  <g transform={`translate(80 50) scale(${zoom}) translate(-80 -50)`}>
                  {[32, 64, 96, 128].map((value) => (
                    <line key={`v-${value}`} x1={value} y1="4" x2={value} y2="96" stroke="rgba(148,163,184,.10)" strokeWidth={0.25 / zoom} />
                  ))}
                  {[25, 50, 75].map((value) => (
                    <line key={`h-${value}`} x1="4" y1={value} x2="156" y2={value} stroke="rgba(148,163,184,.10)" strokeWidth={0.25 / zoom} />
                  ))}
                  <line x1="80" y1="4" x2="80" y2="96" stroke="rgba(148,163,184,.22)" strokeWidth={0.3 / zoom} />
                  {projection.map((point) => {
                    const experience = props.experiences.find((item) => item.id === point.experienceId);
                    const layout = scatterById.get(point.experienceId);
                    if (!experience || !layout) return null;
                    const selected = selectedPointId === point.experienceId;
                    const hovered = hoveredPointId === point.experienceId;
                    const scale = 1 / Math.sqrt(zoom);
                    return (
                      <g
                        key={point.experienceId}
                        onMouseEnter={() => setHoveredPointId(point.experienceId)}
                        onMouseLeave={() => setHoveredPointId(null)}
                      >
                        {layout.showLabel && Math.hypot(layout.labelX - layout.cx, layout.labelY - layout.cy) > 4.4 && (
                          <line
                            x1={layout.cx}
                            y1={layout.cy}
                            x2={layout.labelX}
                            y2={layout.labelY - 0.7}
                            stroke="rgba(148,163,184,.35)"
                            strokeWidth={0.22 * scale}
                          />
                        )}
                        <circle
                          cx={layout.cx}
                          cy={layout.cy}
                          r={4.2 * scale}
                          fill="transparent"
                          className="cursor-pointer focus:outline-none"
                          tabIndex={0}
                          role="button"
                          aria-label={`${experienceTitle(experience)}を選ぶ`}
                          onClick={() => setSelectedPointId(point.experienceId)}
                          onFocus={() => setHoveredPointId(point.experienceId)}
                          onBlur={() => setHoveredPointId(null)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              setSelectedPointId(point.experienceId);
                            }
                          }}
                        >
                          <title>{experienceTitle(experience)}</title>
                        </circle>
                        <circle
                          cx={layout.cx}
                          cy={layout.cy}
                          r={(selected || hovered ? 2.2 : 1.6) * scale}
                          fill={topicColor(point.topicId)}
                          fillOpacity={selected || hovered ? 1 : 0.85}
                          stroke={selected ? '#ffffff' : 'rgba(255,255,255,.35)'}
                          strokeWidth={(selected ? 0.5 : 0.25) * scale}
                          className="pointer-events-none"
                        />
                        {layout.showLabel && activePointId !== point.experienceId && (
                          <text
                            x={layout.labelX}
                            y={layout.labelY}
                            fill="#cbd5e1"
                            fontSize={SCATTER_FONT * scale}
                            textAnchor={layout.anchor}
                            paintOrder="stroke"
                            stroke="#0a1428"
                            strokeWidth={0.55 * scale}
                            className="pointer-events-none"
                          >
                            {layout.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {activeLayout && (
                    // ホバー・選択中の名前だけ最前面に出す。配置済みならその位置、
                    // 省略されていた点は端ではみ出さない向きへ寄せて出す。
                    <text
                      x={activeLayout.showLabel
                        ? activeLayout.labelX
                        : activeLayout.cx + (activeLayout.cx > 130 ? -2.8 : 2.8) / Math.sqrt(zoom)}
                      y={activeLayout.showLabel
                        ? activeLayout.labelY
                        : activeLayout.cy + (activeLayout.cy < 9 ? 4.8 : -2.4) / Math.sqrt(zoom)}
                      fill="#ffffff"
                      fontSize={SCATTER_FONT / Math.sqrt(zoom)}
                      textAnchor={activeLayout.showLabel
                        ? activeLayout.anchor
                        : activeLayout.cx > 130 ? 'end' : 'start'}
                      paintOrder="stroke"
                      stroke="#0a1428"
                      strokeWidth={0.55 / Math.sqrt(zoom)}
                      className="pointer-events-none"
                    >
                      {activeLayout.label}
                    </text>
                  )}
                  </g>
                </svg>
                <p className="absolute bottom-3 left-4 max-w-[calc(100%-2rem)] text-[11px] text-slate-500">
                  色＝話題のまとまり。軸に固定した意味はなく、距離は目安です。重なる名前は点に触れると出ます。
                </p>
                {selectedPointExperience && (
                  // 下のカードは本文3行までで、散布図の下にあるため、
                  // 全文へはこのピルから直接進めるようにする（表示は増やさない）。
                  <p className="absolute left-4 top-3 flex max-w-[min(420px,calc(100%-2rem))] items-center gap-2 rounded-full border border-white/10 bg-[#0d1730]/95 px-3 py-1.5 text-xs text-slate-100" aria-live="polite">
                    <span className="min-w-0 truncate">選択中：{experienceTitle(selectedPointExperience)}</span>
                    <button
                      type="button"
                      onClick={() => props.onOpenExperience(selectedPointExperience.id)}
                      className="shrink-0 font-medium text-sky-300 underline decoration-sky-300/40 underline-offset-2 hover:text-sky-200"
                    >
                      詳細を見る
                    </button>
                  </p>
                )}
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
          <div className="relative h-[calc(100dvh-210px)] min-h-[440px] overflow-hidden rounded-2xl border border-white/5 bg-[#0a1428] sm:min-h-[560px]">
            {nodes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <Network className="mb-3 text-slate-500" size={30} />
                <p className="text-sm leading-relaxed text-slate-400">
                  {props.experiences.length === 0
                    ? '経験を記録して分析すると、ここにつながりが現れます。'
                    : `経験が${props.experiences.length}件あります。分析すると発見・アイデアとのつながりが増えます。`}
                </p>
                <button onClick={() => props.onGoAnalysis()} className="mt-4 rounded-xl bg-white/5 px-4 py-2.5 text-sm text-slate-200 ring-1 ring-white/10 hover:bg-white/10">発見へ進む</button>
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
                            x={(edge.from.x + edge.to.x) / 2 + ((edge.to.y - edge.from.y) / Math.max(1, Math.hypot(edge.to.x - edge.from.x, edge.to.y - edge.from.y))) * (index % 2 === 0 ? 1.4 : -1.4)}
                            y={(edge.from.y + edge.to.y) / 2 - ((edge.to.x - edge.from.x) / Math.max(1, Math.hypot(edge.to.x - edge.from.x, edge.to.y - edge.from.y))) * (index % 2 === 0 ? 1.4 : -1.4)}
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
                    className={`absolute max-w-[140px] -translate-x-1/2 -translate-y-1/2 rounded-full border px-3 py-1.5 text-[10px] font-medium leading-tight transition hover:scale-105 sm:text-xs ${KIND_CLASS[node.kind]} ${selected?.id === node.id ? 'scale-105 ring-2 ring-white/70' : ''}`}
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
                {/* 根拠チップは発見・アイデア画面と同じく押して経験詳細を開けるようにする。
                    経験ノードでは自分自身がチップになるため見出しだけ言い換える。 */}
                {selectedEvidence.length > 0 && (
                  <EvidenceLinks
                    evidence={selectedEvidence}
                    onSelect={props.onOpenExperience}
                    title={selected.kind === 'experience' ? '経験の詳細を開く' : undefined}
                  />
                )}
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
