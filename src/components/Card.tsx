import type { ReactNode } from 'react';

interface CardProps {
  children: ReactNode;
  id?: string;
  className?: string;
  onClick?: () => void;
  glow?: boolean;
}

export default function Card({
  children,
  id,
  className = '',
  onClick,
  glow = false,
}: CardProps) {
  const base =
    'nova-card transition-all duration-200 ' +
    (glow
      ? 'nova-card-accent'
      : 'hover:border-white/15') +
    (onClick ? ' cursor-pointer' : '');
  return (
    <div id={id} className={`${base} ${className}`} onClick={onClick}>
      {children}
    </div>
  );
}
