import { isBrowser } from './env.js';
import { isDocumentPrerendering, readPerformanceNavigationType } from './navigation.js';

export type NavigationType = 'navigate' | 'reload' | 'back_forward' | 'prerender' | 'restore';

export type PageTransitionCallback = (event: PageTransitionEvent) => void;

interface LifecycleState {
  initialized: boolean;
  restored: boolean;
  pageshowObserved: boolean;
  restoreListeners: Set<PageTransitionCallback>;
  hideListeners: Set<PageTransitionCallback>;
}

const state: LifecycleState = {
  initialized: false,
  restored: false,
  pageshowObserved: false,
  restoreListeners: new Set(),
  hideListeners: new Set(),
};

function asPageTransitionEvent(event: Event): PageTransitionEvent {
  return event as PageTransitionEvent;
}

function ensureInitialized(): void {
  if (state.initialized || !isBrowser()) {
    return;
  }
  state.initialized = true;

  window.addEventListener('pageshow', (event) => {
    const pageEvent = asPageTransitionEvent(event);
    state.pageshowObserved = true;
    if (pageEvent.persisted) {
      state.restored = true;
      for (const listener of state.restoreListeners) {
        listener(pageEvent);
      }
    }
  });

  window.addEventListener('pagehide', (event) => {
    const pageEvent = asPageTransitionEvent(event);
    if (pageEvent.persisted) {
      for (const listener of state.hideListeners) {
        listener(pageEvent);
      }
    }
  });
}

export function onRestore(callback: PageTransitionCallback): () => void {
  if (!isBrowser()) {
    return () => undefined;
  }
  ensureInitialized();
  state.restoreListeners.add(callback);
  return () => {
    state.restoreListeners.delete(callback);
  };
}

export function onPageHide(callback: PageTransitionCallback): () => void {
  if (!isBrowser()) {
    return () => undefined;
  }
  ensureInitialized();
  state.hideListeners.add(callback);
  return () => {
    state.hideListeners.delete(callback);
  };
}

export function wasRestored(): boolean {
  if (!isBrowser()) {
    return false;
  }
  ensureInitialized();
  return state.restored;
}

export function hasObservedPageShow(): boolean {
  if (!isBrowser()) {
    return false;
  }
  ensureInitialized();
  return state.pageshowObserved;
}

export function getNavigationType(): NavigationType {
  if (!isBrowser()) {
    return 'navigate';
  }
  ensureInitialized();
  if (state.restored) {
    return 'restore';
  }
  if (isDocumentPrerendering()) {
    return 'prerender';
  }
  return readPerformanceNavigationType();
}

if (isBrowser()) {
  ensureInitialized();
}

/** @internal Test helper. Not part of the public API. */
export function resetLifecycleStateForTests(): void {
  state.restored = false;
  state.pageshowObserved = false;
  state.restoreListeners.clear();
  state.hideListeners.clear();
}
