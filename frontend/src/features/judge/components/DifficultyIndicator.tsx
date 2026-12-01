import React from 'react';

export type DifficultyLevel = 'EASY' | 'MEDIUM' | 'HARD' | 'Easy' | 'Medium' | 'Hard' | string;

export interface DifficultyIndicatorProps {
  difficulty: DifficultyLevel;
  className?: string;
  showText?: boolean;
}

interface DifficultyVisualConfig {
  label: string;
  dotColor: string;
  textColor: string;
  ariaLabel: string;
}

function resolveDifficultyConfig(difficulty: DifficultyLevel): DifficultyVisualConfig {
  const normalized = (difficulty || '').trim().toUpperCase();

  switch (normalized) {
    case 'EASY':
      return {
        label: 'Easy',
        dotColor: 'bg-emerald-500',
        textColor: 'text-emerald-700',
        ariaLabel: 'Difficulty: Easy',
      };
    case 'MEDIUM':
      return {
        label: 'Medium',
        dotColor: 'bg-amber-500',
        textColor: 'text-amber-700',
        ariaLabel: 'Difficulty: Medium',
      };
    case 'HARD':
      return {
        label: 'Hard',
        dotColor: 'bg-rose-500',
        textColor: 'text-rose-700',
        ariaLabel: 'Difficulty: Hard',
      };
    default:
      return {
        label: difficulty || 'Unknown',
        dotColor: 'bg-slate-400',
        textColor: 'text-slate-600',
        ariaLabel: `Difficulty: ${difficulty || 'Unknown'}`,
      };
  }
}

/**
 * Minimal Technical UI Difficulty Indicator
 * Follows the "Dot + Text" pattern:
 * - 6-8px circular dot
 * - Vertically centered with label
 * - No pill background, no outer border, no gradient/shadow
 * - Semantic colors with restrained saturation (WCAG AA compliant)
 */
export const DifficultyIndicator: React.FC<DifficultyIndicatorProps> = ({
  difficulty,
  className = '',
  showText = true,
}) => {
  const config = resolveDifficultyConfig(difficulty);

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium ${config.textColor} ${className}`}
      role="status"
      aria-label={config.ariaLabel}
      data-testid="difficulty-indicator"
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${config.dotColor}`}
        aria-hidden="true"
      />
      {showText && <span>{config.label}</span>}
    </span>
  );
};
