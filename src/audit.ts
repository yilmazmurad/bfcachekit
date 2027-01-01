import { isBrowser } from './env.js';
import { listTrackedResources, type TrackedResourceSnapshot } from './registry.js';
import { getNotRestoredReasons } from './reasons.js';

export type AuditSeverity = 'error' | 'warning' | 'info';

export interface AuditFinding {
  id: string;
  severity: AuditSeverity;
  message: string;
  hint: string;
}

export interface AuditResult {
  findings: AuditFinding[];
  trackedResources: TrackedResourceSnapshot[];
  listenerTrackerInstalled: boolean;
  cacheControlDetectable: false;
}

type AnyListener = EventListenerOrEventListenerObject;

interface TrackerState {
  installed: boolean;
  originalAdd: typeof window.addEventListener | null;
  originalRemove: typeof window.removeEventListener | null;
  unload: Set<AnyListener>;
  beforeunload: Set<AnyListener>;
}

const tracker: TrackerState = {
  installed: false,
  originalAdd: null,
  originalRemove: null,
  unload: new Set(),
  beforeunload: new Set(),
};

function listenerSetFor(type: string): Set<AnyListener> | null {
  if (type === 'unload') {
    return tracker.unload;
  }
  if (type === 'beforeunload') {
    return tracker.beforeunload;
  }
  return null;
}

function uninstallListenerTracker(): void {
  if (!tracker.installed || !isBrowser() || !tracker.originalAdd || !tracker.originalRemove) {
    tracker.installed = false;
    tracker.unload.clear();
    tracker.beforeunload.clear();
    return;
  }
  window.addEventListener = tracker.originalAdd;
  window.removeEventListener = tracker.originalRemove;
  tracker.installed = false;
  tracker.originalAdd = null;
  tracker.originalRemove = null;
  tracker.unload.clear();
  tracker.beforeunload.clear();
}

export function installListenerTracker(): () => void {
  if (!isBrowser()) {
    return () => undefined;
  }
  if (tracker.installed) {
    return uninstallListenerTracker;
  }

  tracker.originalAdd = window.addEventListener.bind(window);
  tracker.originalRemove = window.removeEventListener.bind(window);
  tracker.installed = true;

  window.addEventListener = ((
    type: string,
    listener: AnyListener | null,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (listener) {
      listenerSetFor(type)?.add(listener);
    }
    tracker.originalAdd?.call(window, type, listener as EventListener, options);
  }) as typeof window.addEventListener;

  window.removeEventListener = ((
    type: string,
    listener: AnyListener | null,
    options?: boolean | EventListenerOptions,
  ) => {
    if (listener) {
      listenerSetFor(type)?.delete(listener);
    }
    tracker.originalRemove?.call(window, type, listener as EventListener, options);
  }) as typeof window.removeEventListener;

  return uninstallListenerTracker;
}

export function isListenerTrackerInstalled(): boolean {
  return tracker.installed;
}

export function auditPage(): AuditResult {
  const findings: AuditFinding[] = [];
  const trackedResources = listTrackedResources();

  if (!isBrowser()) {
    return {
      findings,
      trackedResources,
      listenerTrackerInstalled: false,
      cacheControlDetectable: false,
    };
  }

  if (typeof window.onunload === 'function') {
    findings.push({
      id: 'window-onunload',
      severity: 'error',
      message: 'window.onunload is assigned.',
      hint: 'Remove the unload handler. Pages with unload listeners are often ineligible for bfcache.',
    });
  }

  if (typeof window.onbeforeunload === 'function') {
    findings.push({
      id: 'window-onbeforeunload',
      severity: 'warning',
      message: 'window.onbeforeunload is assigned.',
      hint: 'Use beforeunload only when a leave confirmation is required.',
    });
  }

  if (tracker.installed) {
    if (tracker.unload.size > 0) {
      findings.push({
        id: 'unload-listeners',
        severity: 'error',
        message: `${tracker.unload.size} unload listener(s) were registered through the tracker.`,
        hint: 'Replace unload listeners with pagehide. bfcachekit onPageHide() can help.',
      });
    }
    if (tracker.beforeunload.size > 0) {
      findings.push({
        id: 'beforeunload-listeners',
        severity: 'warning',
        message: `${tracker.beforeunload.size} beforeunload listener(s) were registered through the tracker.`,
        hint: 'Keep beforeunload only for unsaved-work prompts.',
      });
    }
  } else {
    findings.push({
      id: 'listener-tracker-optional',
      severity: 'info',
      message:
        'Unload listeners registered with addEventListener are not visible unless installListenerTracker() is called.',
      hint: 'Call installListenerTracker() during development to audit unload and beforeunload listeners.',
    });
  }

  for (const resource of trackedResources) {
    if (!resource.open) {
      continue;
    }
    findings.push({
      id: `open-${resource.kind}`,
      severity: 'warning',
      message: `Tracked ${resource.kind} "${resource.id}" is still open.`,
      hint: 'Use the managed helpers so the resource closes on pagehide and reopens after a bfcache restore.',
    });
  }

  findings.push({
    id: 'cache-control-not-detectable',
    severity: 'info',
    message:
      'Cache-Control of the main document cannot be read cheaply from JavaScript. auditPage() does not issue a HEAD request.',
    hint: 'Inspect response headers on the server, or read notRestoredReasons for response-cache-control-no-store after a blocked history navigation.',
  });

  const reasons = getNotRestoredReasons();
  if (reasons.supported && reasons.flattened.length > 0) {
    findings.push({
      id: 'not-restored-reasons',
      severity: 'warning',
      message: `The last history navigation reported ${reasons.flattened.length} bfcache blocking reason(s).`,
      hint:
        reasons.summarize()[0]?.hints[0] ??
        'Inspect getNotRestoredReasons() for frame-level details.',
    });
  }

  return {
    findings,
    trackedResources,
    listenerTrackerInstalled: tracker.installed,
    cacheControlDetectable: false,
  };
}

export function resetAuditStateForTests(): void {
  uninstallListenerTracker();
}
