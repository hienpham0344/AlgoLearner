import { useId, useState } from 'react';
import { formatVnDateOnly } from '../utils/adminFormatters';

export interface ComboChartPoint {
  label: string;
  date?: string;
  barValue: number;
  lineValue: number | null;
}

export interface AdminComboChartProps {
  title: string;
  points: readonly ComboChartPoint[];
  barLabel: string;
  lineLabel: string;
  barSuffix?: string;
  lineSuffix?: string;
  dateSpanLabel: string;
  scopeNote?: string | null;
  activeIndex: number | null;
  onActiveIndexChange: (index: number | null) => void;
}

function niceUpperBound(maxVal: number, isPercent = false, headroomFactor = 1.1): number {
  if (isPercent) return 100;
  if (maxVal <= 0) return 12;
  const padded = maxVal * headroomFactor;
  const rawStep = padded / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const residual = rawStep / magnitude;
  let niceStep = magnitude;
  if (residual > 8) niceStep = 10 * magnitude;
  else if (residual > 5) niceStep = 8 * magnitude;
  else if (residual > 4) niceStep = 5 * magnitude;
  else if (residual > 2.5) niceStep = 4 * magnitude;
  else if (residual > 2) niceStep = 2.5 * magnitude;
  else if (residual > 1) niceStep = 2 * magnitude;
  return Math.max(4, Math.ceil(padded / niceStep) * niceStep);
}

function formatAxisTick(value: number, suffix = ''): string {
  if (suffix === '%') return `${Math.round(value)}%`;
  if (value >= 1000) {
    const compact = value / 1000;
    return `${Number.isInteger(compact) ? compact.toFixed(0) : compact.toFixed(1)}k`;
  }
  return Math.round(value).toLocaleString('en-US');
}

function formatMetric(value: number, suffix = ''): string {
  if (suffix === '%') return `${value.toLocaleString('en-US')}%`;
  return `${value.toLocaleString('en-US')}${suffix ? ` ${suffix}` : ''}`;
}

export function AdminComboChart({
  title,
  points,
  barLabel,
  lineLabel,
  barSuffix = '',
  lineSuffix = '',
  dateSpanLabel,
  scopeNote,
  activeIndex,
  onActiveIndexChange,
}: AdminComboChartProps) {
  const headingId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="role-chart-studio">
        <div className="role-chart-header">
          <span>
            {dateSpanLabel} · UTC+7{scopeNote ? ` · ${scopeNote}` : ''}
          </span>
          <strong>No matching data</strong>
        </div>
        <p className="role-empty-inline">
          No time intervals match the selected UTC+7 date range. Clear or widen the date filter to
          inspect trend data.
        </p>
      </div>
    );
  }

  const hasLineData = points.some((pt) => pt.lineValue !== null && Number.isFinite(pt.lineValue));
  const rawMaxBar = Math.max(1, ...points.map((pt) => pt.barValue));
  const maxBar = niceUpperBound(rawMaxBar, barSuffix === '%', hasLineData ? 1.55 : 1.15);

  const lineValues = points
    .map((pt) => pt.lineValue)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const rawMaxLine = lineValues.length ? Math.max(1, ...lineValues) : 10;
  const maxLine = niceUpperBound(rawMaxLine, lineSuffix === '%', 1.08);

  // SVG coordinate system (fixed aspect ratio prevents oval dot distortion)
  const SVG_W = 680;
  const SVG_H = 248;
  const PAD_L = 48;
  const PAD_R = hasLineData ? 52 : 18;
  const PAD_T = 28;
  const PAD_B = 34;
  const PLOT_W = SVG_W - PAD_L - PAD_R;
  const PLOT_H = SVG_H - PAD_T - PAD_B;
  const BASELINE_Y = PAD_T + PLOT_H;

  const slotW = PLOT_W / points.length;
  const barW = Math.min(44, Math.max(14, slotW * 0.48));

  const coords = points.map((pt, index) => {
    const cx = PAD_L + slotW * (index + 0.5);
    const barH = pt.barValue <= 0 ? 3 : Math.max(6, (pt.barValue / maxBar) * PLOT_H);
    const barY = BASELINE_Y - barH;
    const lineY =
      pt.lineValue !== null && Number.isFinite(pt.lineValue)
        ? BASELINE_Y - (pt.lineValue / maxLine) * PLOT_H
        : null;
    return { ...pt, cx, barH, barY, lineY };
  });

  const linePointsAttr = coords
    .filter((pt): pt is typeof pt & { lineY: number } => pt.lineY !== null)
    .map((pt) => `${pt.cx.toFixed(1)},${pt.lineY.toFixed(1)}`)
    .join(' ');

  const displayIndex =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < coords.length
      ? hoveredIndex
      : activeIndex !== null && activeIndex >= 0 && activeIndex < coords.length
        ? activeIndex
        : null;
  const highlightedIndex = displayIndex ?? coords.length - 1;
  const highlighted = coords[highlightedIndex];
  const isPinnedOrHovered = displayIndex !== null;

  const tickFractions = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div
      className="role-chart-studio"
      onMouseLeave={() => setHoveredIndex(null)}
    >
      {/* Top Legend + Clear Period Readout */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#e7e7e5] pb-2.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-medium text-[#222427]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[#3a3d42] bg-[#494d53]"
              aria-hidden="true"
            />
            <span>
              Columns: <strong className="font-semibold">{barLabel}</strong>
            </span>
          </span>
          {hasLineData && (
            <span className="inline-flex items-center gap-1.5">
              <span className="relative inline-flex w-4 items-center justify-center" aria-hidden="true">
                <span className="h-[2.5px] w-full rounded-full bg-[#315641]" />
                <span className="absolute h-2 w-2 rounded-full border-[1.5px] border-white bg-[#315641]" />
              </span>
              <span>
                Line: <strong className="font-semibold text-[#315641]">{lineLabel}</strong>
              </span>
            </span>
          )}
        </div>

        <span className="font-mono text-[10.5px] text-[#60646a]">
          {dateSpanLabel} · UTC+7{scopeNote ? ` · ${scopeNote}` : ''}
        </span>
      </div>

      {/* Period Summary Pill (Always Readable, Zero Jargon) */}
      <div
        aria-live="polite"
        className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#e7e7e5] bg-[#f8f8f6] px-3 py-1.5 text-[11.5px]"
      >
        <span className="font-semibold text-[#222427]">
          {isPinnedOrHovered ? highlighted.label : `Latest (${highlighted.label})`}
          {highlighted.date ? ` · ${formatVnDateOnly(highlighted.date)}` : ''}
        </span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]">
          <span className="text-[#222427]">
            {barLabel}: <strong>{formatMetric(highlighted.barValue, barSuffix)}</strong>
          </span>
          {highlighted.lineValue !== null && (
            <span className="text-[#315641]">
              {lineLabel}: <strong>{formatMetric(highlighted.lineValue, lineSuffix)}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Combo SVG Canvas (Columns + Line + Dual Y-Axes) */}
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="h-auto w-full select-none overflow-visible"
        role="img"
        aria-labelledby={headingId}
      >
        <title id={headingId}>
          {title} combo chart comparing {barLabel} columns and {lineLabel} trend line
        </title>

        {/* Horizontal Gridlines + Left/Right Y-Axis Ticks */}
        {tickFractions.map((frac, idx) => {
          const y = BASELINE_Y - frac * PLOT_H;
          const leftTick = formatAxisTick(frac * maxBar, barSuffix);
          const rightTick = formatAxisTick(frac * maxLine, lineSuffix);
          return (
            <g key={idx}>
              <line
                x1={PAD_L}
                y1={y}
                x2={SVG_W - PAD_R}
                y2={y}
                stroke={idx === 0 ? '#d8dad5' : '#ecece9'}
                strokeWidth={1}
                strokeDasharray={idx === 0 ? undefined : '3 3'}
              />
              <text
                x={PAD_L - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#55595f"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {leftTick}
              </text>
              {hasLineData && (
                <text
                  x={SVG_W - PAD_R + 8}
                  y={y + 3.5}
                  textAnchor="start"
                  fill="#315641"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {rightTick}
                </text>
              )}
            </g>
          );
        })}

        {/* Columns Layer */}
        {coords.map((pt, index) => {
          const isActive = isPinnedOrHovered ? displayIndex === index : false;
          const isDimmed = isPinnedOrHovered && !isActive;
          const labelParts = [
            `${pt.label}: ${barLabel} ${formatMetric(pt.barValue, barSuffix)}`,
            pt.lineValue !== null ? `${lineLabel} ${formatMetric(pt.lineValue, lineSuffix)}` : null,
          ]
            .filter(Boolean)
            .join(', ');

          return (
            <g
              key={`bar-${pt.date ?? pt.label}-${index}`}
              role="button"
              tabIndex={0}
              aria-label={labelParts}
              aria-pressed={activeIndex === index}
              style={{ cursor: 'pointer', outline: 'none' }}
              onMouseEnter={() => setHoveredIndex(index)}
              onFocus={() => setHoveredIndex(index)}
              onBlur={() => setHoveredIndex((current) => (current === index ? null : current))}
              onClick={() => onActiveIndexChange(activeIndex === index ? null : index)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onActiveIndexChange(activeIndex === index ? null : index);
                }
              }}
            >
              {/* Full-column hover hit zone */}
              <rect
                x={PAD_L + slotW * index}
                y={PAD_T}
                width={slotW}
                height={PLOT_H + PAD_B}
                fill="transparent"
              />
              {isActive && (
                <rect
                  x={pt.cx - slotW * 0.44}
                  y={PAD_T}
                  width={slotW * 0.88}
                  height={PLOT_H}
                  rx={6}
                  fill="#efefec"
                  opacity={0.75}
                />
              )}
              <rect
                x={pt.cx - barW / 2}
                y={pt.barY}
                width={barW}
                height={pt.barH}
                rx={3}
                fill={isActive ? '#222427' : '#494d53'}
                opacity={isDimmed ? 0.42 : 1}
              />
              {/* Period label on X-axis */}
              <text
                x={pt.cx}
                y={BASELINE_Y + 18}
                textAnchor="middle"
                fill={isActive ? '#222427' : '#777b81'}
                fontWeight={isActive ? 700 : 500}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {pt.label}
              </text>
            </g>
          );
        })}

        {/* Column Value Label Layer (shows value for active or latest column) */}
        <g style={{ pointerEvents: 'none' }}>
          {coords.map((pt, index) => {
            const showBarLabel = isPinnedOrHovered
              ? displayIndex === index
              : index === coords.length - 1;
            if (!showBarLabel) return null;

            const compactBarLabel =
              barSuffix === '%'
                ? `${pt.barValue.toLocaleString('en-US')}%`
                : pt.barValue.toLocaleString('en-US');
            const barTextW = compactBarLabel.length * 6.4;
            const fitsInside = pt.barH >= 22 && barTextW <= barW - 8;

            if (fitsInside) {
              const preferredY = pt.barY + 15;
              const collidesWithLine =
                pt.lineY !== null && Math.abs(pt.lineY - (preferredY - 3)) < 16;
              const textY = collidesWithLine ? BASELINE_Y - 9 : preferredY;
              return (
                <text
                  key={`bar-val-${pt.date ?? pt.label}-${index}`}
                  x={pt.cx}
                  y={textY}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="10"
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {compactBarLabel}
                </text>
              );
            }

            const pillW = Math.max(30, barTextW + 12);
            const pillX = Math.max(
              PAD_L,
              Math.min(SVG_W - PAD_R - pillW, pt.cx - pillW / 2),
            );
            const preferredPillY = Math.max(PAD_T + 2, pt.barY - 19);
            const pillCollidesLine =
              pt.lineY !== null && Math.abs(pt.lineY - (preferredPillY + 8)) < 18;
            const pillY = pillCollidesLine ? BASELINE_Y - 18 : preferredPillY;

            return (
              <g key={`bar-val-${pt.date ?? pt.label}-${index}`}>
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={16}
                  rx={4}
                  fill="#222427"
                />
                <text
                  x={pillX + pillW / 2}
                  y={pillY + 11.5}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="9.5"
                  fontWeight={600}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {compactBarLabel}
                </text>
              </g>
            );
          })}
        </g>

        {/* Trend Line Layer (drawn above columns, pointer-events none) */}
        {hasLineData && linePointsAttr && (
          <g style={{ pointerEvents: 'none' }}>
            <polyline
              fill="none"
              stroke="#ffffff"
              strokeWidth={5}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.85}
              points={linePointsAttr}
            />
            <polyline
              fill="none"
              stroke="#315641"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={linePointsAttr}
            />
            {coords.map((pt, index) => {
              if (pt.lineY === null) return null;
              const isActive = isPinnedOrHovered ? displayIndex === index : index === coords.length - 1;
              return (
                <g key={`dot-${pt.date ?? pt.label}-${index}`}>
                  <circle
                    cx={pt.cx}
                    cy={pt.lineY}
                    r={isActive ? 5.2 : 4}
                    fill={isActive ? '#244231' : '#315641'}
                    stroke="#ffffff"
                    strokeWidth={2.2}
                  />
                  {/* Compact data value label on active or latest dot */}
                  {isActive && pt.lineValue !== null && (() => {
                    const compactLabel =
                      lineSuffix === '%'
                        ? `${pt.lineValue.toLocaleString('en-US')}%`
                        : pt.lineValue.toLocaleString('en-US');
                    const badgeW = Math.max(40, compactLabel.length * 6.8 + 16);
                    const badgeX = Math.max(
                      PAD_L,
                      Math.min(SVG_W - PAD_R - badgeW, pt.cx - badgeW / 2),
                    );
                    const badgeY = Math.max(2, pt.lineY - 26);
                    return (
                      <g>
                        <rect
                          x={badgeX}
                          y={badgeY}
                          width={badgeW}
                          height={18}
                          rx={5}
                          fill="#ffffff"
                          stroke="#315641"
                          strokeWidth={1.35}
                        />
                        <text
                          x={badgeX + badgeW / 2}
                          y={badgeY + 12.5}
                          textAnchor="middle"
                          fill="#244231"
                          fontSize="10"
                          fontWeight={700}
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {compactLabel}
                        </text>
                      </g>
                    );
                  })()}
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}
