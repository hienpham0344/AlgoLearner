import type { CSSProperties, FC } from 'react';
import { cn } from '@/utils/cn';

export interface LoadingScreenProps {
  variant?: 'fullscreen' | 'page' | 'inline';
  /** Skeletons belong to the content component so they share its exact layout. */
  appearance?: 'line';
  message?: string;
  submessage?: string;
  className?: string;
}

export const Skeleton: FC<{ className?: string }> = ({ className }) => (
  <span className={cn('loading-bone', className)} aria-hidden="true" />
);

/** Replaces a value inside its existing text line without changing that line's height. */
export const LoadingValue: FC<{ width?: CSSProperties['width']; className?: string }> = ({ width = '8ch', className }) => (
  <span className={cn('loading-value', className)} style={{ width }} aria-hidden="true">
    <span className="loading-value-measure">0</span>
    <Skeleton className="loading-value-bone" />
  </span>
);

/** Pending work is announced here; visible placeholders belong to the actual page layout. */
export const LoadingScreen: FC<LoadingScreenProps> = ({
  message = 'Preparing your workspace…',
  submessage,
  className,
}) => (
  <span role="status" aria-live="polite" className={cn('sr-only', className)}>
    {message}{submessage ? ` ${submessage}` : ''}
  </span>
);
