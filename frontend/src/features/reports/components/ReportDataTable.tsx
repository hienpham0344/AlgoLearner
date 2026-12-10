import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReportTableColumn, ReportTableRow } from '../types';

interface ReportDataTableProps {
  columns: ReportTableColumn[];
  rows: ReportTableRow[];
  page: number;
  totalPages: number;
  totalElements: number;
  onPageChange: (nextPage: number) => void;
}

export const ReportDataTable: React.FC<ReportDataTableProps> = ({
  columns,
  rows,
  page,
  totalPages,
  totalElements,
  onPageChange,
}) => {
  return (
    <section
      aria-label="Detailed report table"
      className="min-w-0 rounded-xl border border-neutral-200 bg-white"
    >
      <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-neutral-900">Detailed Records</h2>
        <span className="text-xs text-neutral-600 tabular-nums">
          {totalElements} {totalElements === 1 ? 'record' : 'records'}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-10 text-center text-sm text-neutral-600">
          No records match the selected filters.
        </div>
      ) : (
        <div
          className="overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b8381d]"
          tabIndex={0}
          role="region"
          aria-label="Scrollable report records"
        >
          <table className="min-w-full divide-y divide-neutral-200 text-sm">
            <thead className="bg-neutral-50">
              <tr>
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-neutral-600 ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-neutral-50/70">
                  {columns.map((col) => {
                    const val = row.cells[col.key];
                    return (
                      <td
                        key={`${row.id}-${col.key}`}
                        className={`whitespace-nowrap px-4 py-2.5 text-neutral-800 tabular-nums ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                              ? 'text-center'
                              : 'text-left'
                        }`}
                      >
                        {val === null || val === undefined ? '—' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-neutral-200 px-4 py-3 text-xs text-neutral-600">
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 0}
              aria-label="Previous page"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => onPageChange(page + 1)}
              disabled={page + 1 >= totalPages}
              aria-label="Next page"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 font-medium text-neutral-700 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
