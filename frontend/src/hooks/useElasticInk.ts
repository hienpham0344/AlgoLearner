import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const PHASE1_TRANSITION =
  'transform 130ms cubic-bezier(0.4, 0, 0.2, 1), width 130ms cubic-bezier(0.4, 0, 0.2, 1), opacity 140ms ease';
const PHASE2_TRANSITION =
  'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), width 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease';

interface MeasuredRect {
  key: string;
  left: number;
  width: number;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buildInkStyle(left: number, width: number, transition: string): CSSProperties {
  return {
    opacity: 1,
    transform: `translate3d(${left}px, 0, 0)`,
    width: `${width}px`,
    transition,
  };
}

export interface UseElasticInkOptions {
  activeKey: string;
  layoutKey?: string;
  maxStretch?: number;
}

export interface UseElasticInkResult<T extends HTMLElement = HTMLDivElement> {
  containerRef: RefObject<T | null>;
  registerItem: (key: string) => (el: HTMLElement | null) => void;
  ready: boolean;
  style: CSSProperties;
}

/**
 * Style 3 ("Elastic Ink") active underline controller for horizontal tab/nav bars.
 */
export function useElasticInk<T extends HTMLElement = HTMLDivElement>({
  activeKey,
  layoutKey,
  maxStretch = 95,
}: UseElasticInkOptions): UseElasticInkResult<T> {
  const containerRef = useRef<T | null>(null);
  const itemsRef = useRef<Map<string, HTMLElement>>(new Map());
  const lastConnectedItemsRef = useRef<Map<string, HTMLElement>>(new Map());
  const refCallbacksRef = useRef<Map<string, (el: HTMLElement | null) => void>>(new Map());
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;
  const prevRectRef = useRef<MeasuredRect | null>(null);
  const elasticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [nodeRevision, setNodeRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 });

  const registerItem = useCallback((key: string) => {
    let callback = refCallbacksRef.current.get(key);
    if (!callback) {
      callback = (el: HTMLElement | null) => {
        if (el) {
          const prevEl = itemsRef.current.get(key);
          const lastConnectedEl = lastConnectedItemsRef.current.get(key);
          itemsRef.current.set(key, el);
          lastConnectedItemsRef.current.set(key, el);
          if (key === activeKeyRef.current && prevEl !== el && lastConnectedEl !== el) {
            setNodeRevision((revision) => revision + 1);
          }
        } else {
          itemsRef.current.delete(key);
        }
      };
      refCallbacksRef.current.set(key, callback);
    }
    return callback;
  }, []);

  const clearElasticTimer = useCallback(() => {
    if (elasticTimerRef.current !== null) {
      clearTimeout(elasticTimerRef.current);
      elasticTimerRef.current = null;
    }
  }, []);

  const hideIndicator = useCallback(() => {
    clearElasticTimer();
    prevRectRef.current = null;
    setReady(false);
    setStyle({ opacity: 0 });
  }, [clearElasticTimer]);

  const snapIndicator = useCallback(
    (left: number, width: number) => {
      prevRectRef.current = { key: activeKey, left, width };
      setReady(true);
      setStyle(buildInkStyle(left, width, 'none'));
    },
    [activeKey],
  );

  // Two-phase Elastic Ink transition whenever the active key changes.
  useIsomorphicLayoutEffect(() => {
    clearElasticTimer();
    const targetEl = itemsRef.current.get(activeKey);
    if (!targetEl) {
      hideIndicator();
      return;
    }

    const targetLeft = targetEl.offsetLeft;
    const targetWidth = targetEl.offsetWidth;
    if (targetWidth <= 0) {
      hideIndicator();
      return;
    }

    const prev = prevRectRef.current;
    const shouldAnimate = prev !== null && prev.key !== activeKey && !prefersReducedMotion();

    if (!shouldAnimate) {
      snapIndicator(targetLeft, targetWidth);
      return;
    }

    const fromLeft = prev.left;
    const fromWidth = prev.width;
    const minLeft = Math.min(fromLeft, targetLeft);
    const maxRight = Math.max(fromLeft + fromWidth, targetLeft + targetWidth);
    const span = Math.min(maxRight - minLeft, targetWidth + maxStretch);
    const stretchLeft =
      targetLeft > fromLeft
        ? Math.max(fromLeft, targetLeft + targetWidth - span)
        : targetLeft;

    prevRectRef.current = { key: activeKey, left: targetLeft, width: targetWidth };
    setReady(true);
    setStyle(buildInkStyle(stretchLeft, span, PHASE1_TRANSITION));

    elasticTimerRef.current = setTimeout(() => {
      elasticTimerRef.current = null;
      const settledEl = itemsRef.current.get(activeKey);
      const validSettled = settledEl && settledEl.offsetWidth > 0;
      const settledLeft = validSettled ? settledEl.offsetLeft : targetLeft;
      const settledWidth = validSettled ? settledEl.offsetWidth : targetWidth;

      prevRectRef.current = { key: activeKey, left: settledLeft, width: settledWidth };
      setStyle(buildInkStyle(settledLeft, settledWidth, PHASE2_TRANSITION));
    }, 120);

    return clearElasticTimer;
  }, [activeKey, maxStretch, clearElasticTimer, hideIndicator, snapIndicator]);

  // Keep underline pixel-aligned without stretch on layoutKey changes, late mounts, resizes, and font load.
  useIsomorphicLayoutEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    let disposed = false;
    const syncGeometry = () => {
      if (disposed || elasticTimerRef.current !== null) {
        return;
      }
      const activeEl = itemsRef.current.get(activeKey);
      if (!activeEl || activeEl.offsetWidth <= 0) {
        if (prevRectRef.current !== null) {
          hideIndicator();
        }
        return;
      }
      const nextLeft = activeEl.offsetLeft;
      const nextWidth = activeEl.offsetWidth;
      const prev = prevRectRef.current;
      if (
        readyRef.current &&
        prev &&
        prev.key === activeKey &&
        prev.left === nextLeft &&
        prev.width === nextWidth
      ) {
        return;
      }
      snapIndicator(nextLeft, nextWidth);
    };

    syncGeometry();

    window.addEventListener('resize', syncGeometry);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncGeometry);
      if (containerRef.current) {
        observer.observe(containerRef.current);
      }
      const activeEl = itemsRef.current.get(activeKey);
      if (activeEl) {
        observer.observe(activeEl);
      }
    }

    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    void fonts?.ready?.then(syncGeometry);

    return () => {
      disposed = true;
      window.removeEventListener('resize', syncGeometry);
      observer?.disconnect();
    };
  }, [activeKey, layoutKey, nodeRevision, hideIndicator, snapIndicator]);

  return { containerRef, registerItem, ready, style };
}

export type TabSlideDirection = 'none' | 'right' | 'left';

/**
 * Tracks directional pane-enter motion for tab switches. Always returns `'none'`
 * on initial cold mount and whenever `resetKey` changes so initial renders never
 * shift layout.
 */
export function useTabSlideDirection(
  activeKey: string,
  orderedKeys: readonly string[],
  resetKey?: string,
): TabSlideDirection {
  const [state, setState] = useState<{
    activeKey: string;
    resetKey: string | undefined;
    direction: TabSlideDirection;
  }>(() => ({
    activeKey,
    resetKey,
    direction: 'none',
  }));

  if (state.resetKey !== resetKey) {
    setState({
      activeKey,
      resetKey,
      direction: 'none',
    });
    return 'none';
  }

  if (state.activeKey !== activeKey) {
    const prevIndex = orderedKeys.indexOf(state.activeKey);
    const nextIndex = orderedKeys.indexOf(activeKey);
    const nextDirection: TabSlideDirection =
      prevIndex === -1 || nextIndex === -1
        ? 'right'
        : nextIndex >= prevIndex
          ? 'right'
          : 'left';
    setState({
      activeKey,
      resetKey,
      direction: nextDirection,
    });
    return nextDirection;
  }

  return state.direction;
}
