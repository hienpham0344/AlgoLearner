import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/features/practice/utils/viewTransition';

interface AnimatedNumberProps {
  value: number | null;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
  placeholder?: string;
}

export function AnimatedNumber({
  value,
  suffix = '',
  decimals = 2,
  durationMs = 420,
  className = '',
  placeholder = '—',
}: AnimatedNumberProps) {
  const [display, setDisplay] = useState<number | null>(value);
  const prevRef = useRef<number | null>(value);

  useEffect(() => {
    if (value === null || Number.isNaN(value)) {
      prevRef.current = null;
      setDisplay(null);
      return;
    }

    const startVal = prevRef.current;
    prevRef.current = value;

    if (
      startVal === null ||
      prefersReducedMotion() ||
      Math.abs(value - startVal) < 0.25
    ) {
      setDisplay(value);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // ease-out cubic: 1 - (1 - t)^3
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (progress < 1) {
        frameId = window.requestAnimationFrame(step);
      } else {
        setDisplay(value);
      }
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [value, durationMs]);

  if (display === null) {
    return <span className={`gb-tabular ${className}`}>{placeholder}</span>;
  }

  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: decimals,
  }).format(display);

  return (
    <span className={`gb-tabular ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}

