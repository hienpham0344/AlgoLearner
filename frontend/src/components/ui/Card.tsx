import React from 'react';
import { cn } from '@/utils/cn';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'glass' | 'interactive';
}

export const Card: React.FC<CardProps> = ({
  className,
  variant = 'default',
  children,
  ...props
}) => {
  const base = 'rounded-2xl transition-all duration-200';

  const variants = {
    default:
      'bg-white border border-slate-200 shadow-sm dark:bg-slate-900 dark:border-slate-800',
    glass:
      'bg-white/90 backdrop-blur-xl border border-slate-200/90 shadow-md dark:bg-slate-900/80 dark:border-slate-800/80',
    interactive:
      'bg-white border border-slate-200 shadow-sm hover:border-indigo-300 hover:shadow-md cursor-pointer dark:bg-slate-900/90 dark:border-slate-800 dark:hover:border-slate-700/80',
  };

  return (
    <div className={cn(base, variants[variant], className)} {...props}>
      {children}
    </div>
  );
};
