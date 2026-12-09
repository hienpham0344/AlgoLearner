import React from 'react';
import type { ReportChartPoint } from '../types';

interface ReportBarChartProps {
  title: string;
  points: ReportChartPoint[];
}

export const ReportBarChart: React.FC<ReportBarChartProps> = ({ title, points }) => {
  if (points.length === 0) {
    return (
      <section
        aria-label={title}
        className="min-w-0 rounded-xl border border-neutral-200 bg-white p-5"
      >
        <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
        <p className="mt-4 text-sm text-neutral-600">No chart data available for the selected range.</p>
      </section>
    );
  }

  const maxVal = Math.max(...points.map((p) => p.value), 1);

  return (
    <section
      aria-label={title}
      className="min-w-0 rounded-xl border border-neutral-200 bg-white p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-neutral-900">{title}</h2>
        <span className="text-xs text-neutral-600">{points.length} data points</span>
      </div>

      <div
        role="img"
        aria-label={`${title}: ${points.map((p) => `${p.label} ${p.value}`).join(', ')}`}
        className="mt-4 flex h-44 items-end gap-2 overflow-x-auto border-b border-neutral-200 pb-2"
      >
        {points.map((point) => {
          const heightPct = Math.max(4, Math.round((point.value / maxVal) * 100));
          return (
            <div
              key={point.label}
              className="flex h-full min-w-[44px] flex-1 flex-col items-center justify-end gap-1.5"
            >
              <span className="text-[11px] font-medium text-neutral-700 tabular-nums">
                {point.value}
              </span>
              <div
                className="w-full max-w-[36px] rounded-t-md bg-[#b8381d]/85 transition-all hover:bg-[#b8381d]"
                style={{ height: `${heightPct}%` }}
                title={`${point.label}: ${point.value}`}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex gap-2 overflow-x-auto">
        {points.map((point) => (
          <div
            key={`${point.label}-label`}
            className="min-w-[44px] flex-1 truncate text-center text-[11px] text-neutral-600"
            title={point.label}
          >
            {point.label}
          </div>
        ))}
      </div>
    </section>
  );
};
