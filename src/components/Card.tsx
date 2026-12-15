import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  glow?: boolean;
}

export default function Card({
  children,
  className = '',
  onClick,
  glow = false,
}: CardProps) {
  const base =
    'rounded-2xl border transition-all duration-200 ' +
    (glow
      ? 'border-fuchsia-400/20 bg-[#141021] shadow-[0_0_24px_rgba(217,70,239,0.15)]'
      : 'border-white/5 bg-white/[0.03] hover:border-white/10') +
    (onClick ? ' cursor-pointer' : '');
  return (
    <div className={`${base} ${className}`} onClick={onClick}>
      {children}
    </div>
  );
}
