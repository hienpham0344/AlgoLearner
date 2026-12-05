import React from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import type { ExportResult, ReportExportFormat } from '../types';

interface ExportActionsProps {
  disabled?: boolean;
  isExporting: ReportExportFormat | null;
  lastExport: ExportResult | null;
  exportError: string | null;
  onExport: (format: ReportExportFormat) => void;
}

export const ExportActions: React.FC<ExportActionsProps> = ({
  disabled = false,
  isExporting,
  lastExport,
  exportError,
  onExport,
}) => {
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled || isExporting !== null}
          onClick={() => onExport('csv')}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileText className="h-4 w-4 text-neutral-600" aria-hidden="true" />
          <span>{isExporting === 'csv' ? 'Exporting CSV...' : 'Export CSV'}</span>
          <Download className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={disabled || isExporting !== null}
          onClick={() => onExport('xlsx')}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileSpreadsheet className="h-4 w-4 text-neutral-600" aria-hidden="true" />
          <span>{isExporting === 'xlsx' ? 'Exporting Excel...' : 'Export Excel'}</span>
          <Download className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
        </button>
      </div>

      <div aria-live="polite" className="min-h-[1.25rem] text-xs">
        {exportError ? (
          <span className="text-red-700" role="alert">
            {exportError}
          </span>
        ) : lastExport ? (
          <span className="text-emerald-700">
            Downloaded {lastExport.filename} ({Math.max(1, Math.round(lastExport.sizeBytes / 1024))} KB)
          </span>
        ) : null}
      </div>
    </div>
  );
};
