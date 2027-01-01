import { isBrowser } from './env.js';

export interface NavigationEntryLike {
  readonly type?: string;
  readonly notRestoredReasons?: unknown;
}

export type PerformanceNavigationType = 'navigate' | 'reload' | 'back_forward' | 'prerender';

interface LegacyPerformanceNavigation {
  readonly type?: number;
}

export function getNavigationEntry(): NavigationEntryLike | undefined {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return undefined;
  }
  try {
    const entries = performance.getEntriesByType('navigation');
    const last = entries[entries.length - 1];
    return last as NavigationEntryLike | undefined;
  } catch {
    return undefined;
  }
}

export function readPerformanceNavigationType(): PerformanceNavigationType {
  if (!isBrowser()) {
    return 'navigate';
  }

  const entry = getNavigationEntry();
  const type = entry?.type;
  if (type === 'reload' || type === 'back_forward' || type === 'prerender' || type === 'navigate') {
    return type;
  }

  const legacy = (performance as Performance & { navigation?: LegacyPerformanceNavigation })
    .navigation;
  if (legacy?.type === 1) {
    return 'reload';
  }
  if (legacy?.type === 2) {
    return 'back_forward';
  }
  return 'navigate';
}

export function isDocumentPrerendering(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  return Boolean((document as Document & { prerendering?: boolean }).prerendering);
}
