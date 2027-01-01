import { isBrowser } from './env.js';
import { hasObservedPageShow, wasRestored } from './lifecycle.js';
import { readPerformanceNavigationType } from './navigation.js';
import { getNotRestoredReasons, type FlattenedReason } from './reasons.js';
import { redactUrl } from './url.js';

export interface NotRestoredReportReason {
  reason: string;
  category: FlattenedReason['category'];
  path: string[];
  url: string | null;
  src: string | null;
  id: string | null;
  name: string | null;
}

export interface NotRestoredReport {
  v: 1;
  type: 'back_forward';
  restored: false;
  supported: boolean;
  masked: boolean;
  url: string | null;
  reasons: NotRestoredReportReason[];
}

export interface ReportNotRestoredReasonsOptions {
  endpoint?: string;
  onReport?: (report: NotRestoredReport) => void;
  sampleRate?: number;
  includeUrls?: boolean;
}

function currentDocumentUrl(): string | null {
  if (typeof location === 'undefined' || typeof location.href !== 'string') {
    return null;
  }
  return location.href;
}

function buildReport(includeUrls: boolean): NotRestoredReport {
  const result = getNotRestoredReasons();
  return {
    v: 1,
    type: 'back_forward',
    restored: false,
    supported: result.supported,
    masked: result.masked,
    url: redactUrl(currentDocumentUrl(), includeUrls),
    reasons: result.flattened.map((item) => ({
      reason: item.reason,
      category: item.category,
      path: item.path,
      url: redactUrl(item.url, includeUrls),
      src: redactUrl(item.src, includeUrls),
      id: item.id,
      name: item.name,
    })),
  };
}

function sendReport(endpoint: string, body: string): void {
  const beacon = typeof navigator !== 'undefined' ? navigator.sendBeacon : undefined;
  if (typeof beacon === 'function') {
    try {
      const payload =
        typeof Blob === 'function' ? new Blob([body], { type: 'application/json' }) : body;
      if (beacon.call(navigator, endpoint, payload)) {
        return;
      }
    } catch {
      // Fall through to fetch keepalive.
    }
  }

  if (typeof fetch === 'function') {
    void fetch(endpoint, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json' },
      keepalive: true,
    }).catch(() => undefined);
  }
}

function shouldSample(sampleRate: number): boolean {
  if (sampleRate >= 1) {
    return true;
  }
  if (sampleRate <= 0) {
    return false;
  }
  return Math.random() < sampleRate;
}

function emitReport(options: ReportNotRestoredReasonsOptions): void {
  if (wasRestored()) {
    return;
  }
  if (readPerformanceNavigationType() !== 'back_forward') {
    return;
  }
  const sampleRate = options.sampleRate ?? 1;
  if (!shouldSample(sampleRate)) {
    return;
  }

  const report = buildReport(options.includeUrls === true);
  options.onReport?.(report);
  if (options.endpoint) {
    sendReport(options.endpoint, JSON.stringify(report));
  }
}

export function reportNotRestoredReasons(options: ReportNotRestoredReasonsOptions): void {
  if (!isBrowser()) {
    return;
  }
  if (!options.endpoint && !options.onReport) {
    return;
  }

  const run = (): void => {
    emitReport(options);
  };

  if (
    hasObservedPageShow() ||
    (typeof document !== 'undefined' && document.readyState === 'complete')
  ) {
    run();
    return;
  }

  window.addEventListener(
    'pageshow',
    () => {
      run();
    },
    { once: true },
  );
}
