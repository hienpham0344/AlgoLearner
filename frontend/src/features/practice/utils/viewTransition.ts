/** Checks whether the user prefers reduced motion. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Runs a DOM/state transition inside the browser View Transitions API when supported
 * and when reduced motion is not requested.
 */
export function runViewTransition(update: () => void): void {
  const doc =
    typeof document !== 'undefined'
      ? (document as Document & { startViewTransition?: (cb: () => void) => unknown })
      : null;

  if (!doc?.startViewTransition || prefersReducedMotion()) {
    update();
    return;
  }

  try {
    doc.startViewTransition(() => {
      update();
    });
  } catch {
    update();
  }
}

