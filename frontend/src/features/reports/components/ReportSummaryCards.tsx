import React from 'react';
import type { ReportSummaryMetric } from '../types';

interface ReportSummaryCardsProps {
  metrics: ReportSummaryMetric[];
}

export const ReportSummaryCards: React.FC<ReportSummaryCardsProps> = ({ metrics }) => {
  if (metrics.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Report summary metrics"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {metrics.map((metric) => (
        <div
          key={metric.key}
          className="min-w-0 rounded-xl border border-neutral-200 bg-white p-4"
        >
          <p className="text-xs font-medium text-neutral-600">{metric.label}</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-neutral-900 tabular-nums">
            {metric.value}
            {metric.unit ? (
              <span className="ml-1 text-sm font-normal text-neutral-600">{metric.unit}</span>
            ) : null}
          </p>
        </div>
      ))}
    </section>
  );
};
