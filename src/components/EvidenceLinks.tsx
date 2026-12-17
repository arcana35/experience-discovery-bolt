import { Link2 } from 'lucide-react';

interface EvidenceLinksProps {
  evidence: Array<{ id: string; title: string }>;
  onSelect?: (id: string) => void;
  title?: string;
}

export default function EvidenceLinks({
  evidence,
  onSelect,
  title = '根拠となった経験',
}: EvidenceLinksProps) {
  if (evidence.length === 0) return null;
  return (
    <div className="mt-4 pt-4 border-t border-white/5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-sky-300/80 mb-2">
        <Link2 size={14} />
        {title}
      </p>
      <div className="flex flex-wrap gap-2">
        {evidence.map((e) => onSelect ? (
          <button
            key={e.id}
            type="button"
            onClick={() => onSelect(e.id)}
            className="inline-flex max-w-full items-center rounded-lg bg-sky-400/10 px-3 py-1.5 text-xs text-sky-200 ring-1 ring-sky-400/20 hover:bg-sky-400/20 hover:ring-sky-400/40 transition-colors text-left"
            title="経験の詳細を開く"
          >
            <span className="truncate">{e.title}</span>
          </button>
        ) : (
          <span key={e.id} className="inline-flex max-w-full items-center rounded-lg bg-sky-400/10 px-3 py-1.5 text-xs text-sky-200 ring-1 ring-sky-400/20">
            <span className="truncate">{e.title}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
