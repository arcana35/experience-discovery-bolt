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
      ? 'border-white/10 bg-[#0d1730]'
      : 'border-white/5 bg-white/[0.03] hover:border-white/10') +
    (onClick ? ' cursor-pointer' : '');
  return (
    <div className={`${base} ${className}`} onClick={onClick}>
      {children}
    </div>
  );
}
