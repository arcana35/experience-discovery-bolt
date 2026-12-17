export type FlowStep = 'record' | 'discovery' | 'space' | 'idea';

interface FlowStepsProps {
  current: FlowStep;
  onRecord?: () => void;
  onDiscovery?: () => void;
  onSpace?: () => void;
  onIdea?: () => void;
  className?: string;
}

const STEPS: Array<{ id: FlowStep; label: string; action: keyof FlowStepsProps }> = [
  { id: 'record', label: '記録', action: 'onRecord' },
  { id: 'discovery', label: '発見', action: 'onDiscovery' },
  { id: 'space', label: '意味空間', action: 'onSpace' },
  { id: 'idea', label: 'アイデア x²+1', action: 'onIdea' },
];

/** デモでも迷わないよう、全画面で同じ順番・同じ言葉の流れを示す。 */
export default function FlowSteps(props: FlowStepsProps) {
  return (
    <nav
      className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm ${props.className ?? ''}`}
      aria-label="アプリの流れ"
    >
      {STEPS.map((step, index) => {
        const action = props[step.action] as (() => void) | undefined;
        const current = step.id === props.current;
        return (
          <span key={step.id} className="inline-flex items-center gap-1.5">
            {index > 0 && (
              <span aria-hidden="true" className="text-slate-600">
                →
              </span>
            )}
            {action && !current ? (
              <button
                type="button"
                onClick={action}
                className="rounded-md px-1.5 py-1 text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                {step.label}
              </button>
            ) : (
              <span
                aria-current={current ? 'step' : undefined}
                className={
                  current
                    ? 'rounded-md bg-sky-400/10 px-1.5 py-1 font-medium text-sky-200 ring-1 ring-sky-300/25'
                    : 'px-1.5 py-1 text-slate-400'
                }
              >
                {step.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
