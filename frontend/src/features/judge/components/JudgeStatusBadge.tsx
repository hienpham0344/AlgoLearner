import React from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
  AlertTriangle,
  Loader2,
  Hourglass,
  ServerCrash,
} from 'lucide-react';
import type { JudgeStatus } from '../types/judge';
import { getStatusBadgeConfig } from '../utils/judgeUtils';

interface JudgeStatusBadgeProps {
  status: JudgeStatus | string;
  className?: string;
  showIcon?: boolean;
}

export const JudgeStatusBadge: React.FC<JudgeStatusBadgeProps> = ({
  status,
  className = '',
  showIcon = true,
}) => {
  const config = getStatusBadgeConfig(status);

  const getStyleByVariant = (variant: string) => {
    switch (variant) {
      case 'success':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'danger':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'warning':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'purple':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'running':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'queued':
        return 'bg-slate-100 text-slate-700 border-slate-200';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  const renderIcon = () => {
    if (!showIcon) return null;
    switch (config.variant) {
      case 'success':
        return <CheckCircle2 size={13} className="text-emerald-700" aria-hidden="true" />;
      case 'danger':
        return status === 'SANDBOX_ERROR' ? (
          <ServerCrash size={13} className="text-rose-700" aria-hidden="true" />
        ) : (
          <XCircle size={13} className="text-rose-700" aria-hidden="true" />
        );
      case 'warning':
        return status === 'MEMORY_LIMIT_EXCEEDED' ? (
          <Cpu size={13} className="text-amber-700" aria-hidden="true" />
        ) : (
          <Clock size={13} className="text-amber-700" aria-hidden="true" />
        );
      case 'purple':
        return <AlertTriangle size={13} className="text-purple-700" aria-hidden="true" />;
      case 'running':
        return <Loader2 size={13} className="animate-spin text-blue-700" aria-hidden="true" />;
      case 'queued':
        return <Hourglass size={13} className="text-slate-600" aria-hidden="true" />;
      default:
        return null;
    }
  };

  const getAriaLabel = () => {
    if (status === 'TIME_LIMIT_EXCEEDED') return 'CPU time limit exceeded';
    if (status === 'ACCEPTED') return 'All test cases passed';
    return `Execution status: ${config.label}`;
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border transition-colors ${getStyleByVariant(
        config.variant
      )} ${className}`}
      role="status"
      aria-label={getAriaLabel()}
    >
      {renderIcon()}
      <span>{config.label}</span>
    </span>
  );
};
