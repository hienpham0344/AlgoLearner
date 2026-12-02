import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
  AlertTriangle,
  AlertCircle,
  Loader2,
  Hourglass,
  ServerCrash,
} from 'lucide-react';
import type { JudgeStatus } from '../types/judge';
import { getStatusBadgeConfig } from '../utils/judgeUtils';

export interface JudgeStatusBadgeProps {
  status: JudgeStatus | string;
  className?: string;
  showIcon?: boolean;
  compact?: boolean;
}

/**
 * Minimal Technical UI Verdict Badge
 * Follows the "Outlined Semantic Badge" pattern:
 * - Subtle translucent/tinted background (bg-{color}-50/60 or dark equivalent)
 * - Delicate border matching the semantic color family
 * - Matching icon and text color
 * - Compact height and balanced padding (px-2 py-0.5)
 * - Rounded-md border radius to match engineering / technical tooling
 * - No high-saturation solid fills, heavy drop shadows, or decorative gradients
 */
export const JudgeStatusBadge: React.FC<JudgeStatusBadgeProps> = ({
  status,
  className = '',
  showIcon = true,
  compact = false,
}) => {
  const config = getStatusBadgeConfig(status);

  const getStyleByVariant = (variant: string) => {
    switch (variant) {
      case 'success':
        return 'border-emerald-500/50 text-emerald-600 dark:border-emerald-600/50 dark:text-emerald-400 bg-transparent';
      case 'danger':
        return 'border-rose-500/50 text-rose-600 dark:border-rose-600/50 dark:text-rose-400 bg-transparent';
      case 'warning':
        return 'border-amber-500/50 text-amber-600 dark:border-amber-600/50 dark:text-amber-400 bg-transparent';
      case 'purple':
        return 'border-purple-500/50 text-purple-600 dark:border-purple-600/50 dark:text-purple-400 bg-transparent';
      case 'running':
        return 'border-blue-500/50 text-blue-600 dark:border-blue-600/50 dark:text-blue-400 bg-transparent';
      case 'queued':
        return 'border-slate-400/50 text-slate-600 dark:border-slate-600/50 dark:text-slate-400 bg-transparent';
      default:
        return 'border-slate-400/50 text-slate-600 dark:border-slate-600/50 dark:text-slate-400 bg-transparent';
    }
  };

  const renderIcon = () => {
    if (!showIcon) return null;
    const iconSize = 12;

    switch (config.variant) {
      case 'success':
        return <CheckCircle2 size={iconSize} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
      case 'danger':
        if (status === 'SANDBOX_ERROR' || status === 'INTERNAL_ERROR') {
          return <ServerCrash size={iconSize} className="shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />;
        }
        if (status === 'RUNTIME_ERROR') {
          return <AlertCircle size={iconSize} className="shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />;
        }
        return <XCircle size={iconSize} className="shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />;
      case 'warning':
        if (status === 'MEMORY_LIMIT_EXCEEDED') {
          return <Cpu size={iconSize} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
        }
        return <Clock size={iconSize} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
      case 'purple':
        return <AlertTriangle size={iconSize} className="shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />;
      case 'running':
        return <Loader2 size={iconSize} className="shrink-0 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />;
      case 'queued':
        return <Hourglass size={iconSize} className="shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />;
      default:
        return null;
    }
  };

  const getAriaLabel = () => {
    if (status === 'TIME_LIMIT_EXCEEDED') return 'CPU time limit exceeded';
    if (status === 'ACCEPTED') return 'All test cases passed';
    if (status === 'MEMORY_LIMIT_EXCEEDED') return 'Memory limit exceeded';
    return `Verdict: ${config.label}`;
  };

  const resolveLabel = () => {
    if (compact) {
      if (status === 'TIME_LIMIT_EXCEEDED') return 'TLE';
      if (status === 'MEMORY_LIMIT_EXCEEDED') return 'MLE';
      if (status === 'WRONG_ANSWER') return 'WA';
      if (status === 'COMPILATION_ERROR') return 'CE';
      if (status === 'RUNTIME_ERROR') return 'RE';
      if (status === 'ACCEPTED') return 'AC';
    }
    return config.label;
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap transition-colors select-none ${getStyleByVariant(
        config.variant
      )} ${className}`}
      role="status"
      aria-label={getAriaLabel()}
      data-testid="judge-status-badge"
    >
      {renderIcon()}
      <span className="leading-tight">{resolveLabel()}</span>
    </span>
  );
};
