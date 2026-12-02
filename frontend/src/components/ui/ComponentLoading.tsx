import { cn } from '@/utils/cn';

/** For a component that cannot render yet. Pending API values use that component's skeleton. */
export function ComponentLoading({ message = 'Loading…', variant = 'page', className }: {
  message?: string;
  variant?: 'page' | 'inline';
  className?: string;
}) {
  return <div className={cn('component-loading', `component-loading--${variant}`, className)} role="status" aria-live="polite">
    <span className="component-loading-dots" aria-hidden="true"><i /><i /><i /></span>
    <span className="component-loading-label">{message}</span>
  </div>;
}
