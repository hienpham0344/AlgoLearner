import React, { useRef } from 'react';
import { Calendar, RotateCcw, Search } from 'lucide-react';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { validateReportDateRange } from '../utils/reportValidation';

export interface ReportCategoryOption<T extends string> {
  value: T;
  label: string;
}

interface ReportFiltersBarProps<T extends string> {
  category: T;
  categories: Array<ReportCategoryOption<T>>;
  fromDate: string;
  toDate: string;
  onCategoryChange: (category: T) => void;
  onFromDateChange: (fromDate: string) => void;
  onToDateChange: (toDate: string) => void;
  onApply: () => void;
  onReset: () => void;
  isFetching?: boolean;
}

export function ReportFiltersBar<T extends string>({
  category,
  categories,
  fromDate,
  toDate,
  onCategoryChange,
  onFromDateChange,
  onToDateChange,
  onApply,
  onReset,
  isFetching = false,
}: ReportFiltersBarProps<T>) {
  const fromInputRef = useRef<HTMLInputElement>(null);
  const toInputRef = useRef<HTMLInputElement>(null);
  const validation = validateReportDateRange({ fromDate, toDate });
  const hasError = !validation.valid;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validation.valid) {
      onApply();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-neutral-200 bg-white p-4 shadow-xs"
      aria-label="Report filters"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="report-category" className="text-xs font-medium text-neutral-700">
            Report Category
          </label>
          <FilterSelect
            label="Filter by report category"
            value={category}
            options={categories}
            onValueChange={(val) => onCategoryChange(val as T)}
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="report-from-date" className="text-xs font-medium text-neutral-700">
            From Date (UTC+7)
          </label>
          <div className="relative flex items-center">
            <input
              ref={fromInputRef}
              id="report-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => onFromDateChange(e.target.value)}
              aria-invalid={Boolean(validation.errors.fromDate || validation.errors.range)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-3 pr-9 text-sm text-slate-900 focus:border-[#d64527] focus:outline-none focus:ring-2 focus:ring-[#d64527]/20"
            />
            <button
              type="button"
              onClick={() => fromInputRef.current?.showPicker?.()}
              aria-label="Open start date picker"
              className="absolute right-2.5 text-slate-400 hover:text-slate-700"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="report-to-date" className="text-xs font-medium text-neutral-700">
            To Date (UTC+7)
          </label>
          <div className="relative flex items-center">
            <input
              ref={toInputRef}
              id="report-to-date"
              type="date"
              value={toDate}
              onChange={(e) => onToDateChange(e.target.value)}
              aria-invalid={Boolean(validation.errors.toDate || validation.errors.range)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-3 pr-9 text-sm text-slate-900 focus:border-[#d64527] focus:outline-none focus:ring-2 focus:ring-[#d64527]/20"
            />
            <button
              type="button"
              onClick={() => toInputRef.current?.showPicker?.()}
              aria-label="Open end date picker"
              className="absolute right-2.5 text-slate-400 hover:text-slate-700"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex items-end gap-2">
          <button
            type="submit"
            disabled={hasError || isFetching}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#d64527] px-3.5 text-sm font-medium text-white transition-colors hover:bg-[#b8381d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d64527] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>{isFetching ? 'Loading...' : 'Apply'}</span>
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={isFetching}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {hasError && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          {validation.errors.fromDate || validation.errors.toDate || validation.errors.range}
        </div>
      )}
    </form>
  );
}
