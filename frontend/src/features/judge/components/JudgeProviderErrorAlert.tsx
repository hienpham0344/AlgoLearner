import React from 'react';
import { AlertCircle, RefreshCw, ServerCrash, Clock, ShieldX } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { JudgeProviderError } from '../types/judge';

interface JudgeProviderErrorAlertProps {
  error: JudgeProviderError;
  onRetry?: () => void;
  className?: string;
}

export const JudgeProviderErrorAlert: React.FC<JudgeProviderErrorAlertProps> = ({
  error,
  onRetry,
  className = '',
}) => {
  const getIcon = () => {
    if (error.isSandboxUnavailable) {
      return <ServerCrash size={18} className="text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (error.isTimeout) {
      return <Clock size={18} className="text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (error.status === 403) {
      return <ShieldX size={18} className="text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />;
    }
    return <AlertCircle size={18} className="text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />;
  };

  const getBorderColor = () => {
    if (error.isTimeout) return 'border-amber-800/80 bg-amber-950/40 text-amber-200';
    if (error.isRateLimit) return 'border-amber-800/80 bg-amber-950/40 text-amber-200';
    return 'border-rose-800/80 bg-rose-950/50 text-rose-200';
  };

  const getHeading = () => {
    if (error.isSandboxUnavailable) return 'Sandbox Service Unavailable (SANDBOX_ERROR)';
    if (error.isTimeout) return 'Execution Timeout';
    if (error.isRateLimit) return 'Rate Limit Exceeded';
    return error.errorCode ? `Execution Error (${error.errorCode})` : 'Execution Error';
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`p-3.5 rounded-xl border ${getBorderColor()} space-y-2.5 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {getIcon()}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider font-sans">
              {getHeading()}
            </h4>
            <p className="text-xs font-sans mt-0.5 opacity-90 leading-relaxed">
              {error.userMessage}
            </p>
          </div>
        </div>

        {onRetry && (
          <Button
            type="button"
            size="sm"
            onClick={onRetry}
            className="shrink-0 h-7 text-xs font-bold gap-1 px-3 bg-[#d64527] hover:bg-[#b8381e] text-white border border-[#d64527] shadow-xs hover:shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527]"
            aria-label="Retry code evaluation"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Try again</span>
          </Button>
        )}
      </div>

      {error.details && (
        <pre className="text-[11px] font-mono p-2 rounded-lg bg-black/40 text-rose-300 overflow-x-auto whitespace-pre-wrap max-h-32">
          {error.details}
        </pre>
      )}
    </div>
  );
};
