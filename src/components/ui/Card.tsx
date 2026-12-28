import type { HTMLAttributes, ReactNode } from 'react';

export function Card({
  children,
  className = '',
  padding = 'md',
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}) {
  const padMap = {
    none: '',
    sm: 'p-4',
    md: 'p-5',
    lg: 'p-6',
  };

  return (
    <div
      className={`rounded-xl border border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0F172A] ${padMap[padding]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
