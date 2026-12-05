import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { getApiSource, observeApiSource, resolveDemoFlags, subscribeApiSource } from '@/services/apiSource';
import { SESSION_REFRESHED_EVENT, UNAUTHORIZED_EVENT } from '@/services/apiClient';

export const useApiSource = () => useSyncExternalStore(subscribeApiSource, getApiSource, getApiSource);

function getStoredToken(): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem('algolearner_token');
    if (typeof window !== 'undefined') return window.localStorage.getItem('algolearner_token');
    return null;
  } catch {
    return null;
  }
}

function subscribeStoredToken(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (event: Event) => {
    if (!('key' in event) || event.key === null || event.key === 'algolearner_token') listener();
  };
  window.addEventListener(UNAUTHORIZED_EVENT, listener);
  window.addEventListener(SESSION_REFRESHED_EVENT, listener);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    window.removeEventListener(SESSION_REFRESHED_EVENT, listener);
    window.removeEventListener('storage', handleStorage);
  };
}

function useDemoFlags() {
  const source = useApiSource();
  const token = useSyncExternalStore(subscribeStoredToken, getStoredToken, getStoredToken);
  return resolveDemoFlags({ source, mode: import.meta.env.MODE, token });
}

export const useIsDemoMode = (): boolean => useDemoFlags().isDemoMode;

export const useIsPrototypeDemo = (): boolean => useDemoFlags().isPrototypeDemo;

export const STATUS_POLL_INTERVAL_MS = 60_000;

export function BackendStatusBanner() {
  const source = useApiSource();
  const bannerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const check = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const response = await fetch('/api/v1/status', { signal: controller.signal, cache: 'no-store' });
        const headerSource = response.headers.get('X-Algolearner-Source');
        if (headerSource) {
          observeApiSource(headerSource);
        } else if (response.ok) {
          const body = (await response.json().catch(() => null)) as { data?: { source?: string } } | null;
          observeApiSource(body?.data?.source);
        }
      } catch { /* Connection errors do not authorize mock data; only the local proxy does. */ }
    };
    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void check();
      }
    };
    void check();
    const interval = setInterval(() => { void check(); }, STATUS_POLL_INTERVAL_MS);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      controller.abort();
      clearInterval(interval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const setHeight = () => {
      const h = source === 'mock' && bannerRef.current ? bannerRef.current.offsetHeight : 0;
      document.documentElement.style.setProperty('--alg-banner-h', `${h}px`);
    };
    setHeight();
    if (typeof ResizeObserver === 'undefined' || !bannerRef.current) {
      return () => {
        document.documentElement.style.setProperty('--alg-banner-h', '0px');
      };
    }
    const observer = new ResizeObserver(setHeight);
    observer.observe(bannerRef.current);
    return () => {
      observer.disconnect();
      document.documentElement.style.setProperty('--alg-banner-h', '0px');
    };
  }, [source]);
  if (source !== 'mock') return null;
  return <div ref={bannerRef} role="status" className="alg-backend-status-banner sticky top-0 z-40 bg-amber-100 px-4 py-2 text-center text-sm text-amber-950 border-b border-amber-200/80">
    Backend is not running — using demo data, changes will not be saved.
    {' '}Demo account: learner@example.test / DemoPass123!
  </div>;
}
