import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportNotRestoredReasons } from '../src/index.js';
import { dispatchPageTransition, mockNavigationEntry } from './helpers.js';

describe('reportNotRestoredReasons', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does nothing when the navigation was restored from bfcache', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        url: 'https://example.com/?q=1',
        reasons: [{ reason: 'websocket' }],
        children: [],
      },
    });
    dispatchPageTransition('pageshow', true);
    const onReport = vi.fn();
    reportNotRestoredReasons({ onReport });
    expect(onReport).not.toHaveBeenCalled();
  });

  it('does nothing for non-history navigations', () => {
    mockNavigationEntry({ type: 'navigate', notRestoredReasons: null });
    dispatchPageTransition('pageshow', false);
    const onReport = vi.fn();
    reportNotRestoredReasons({ onReport });
    expect(onReport).not.toHaveBeenCalled();
  });

  it('reports a redacted compact payload after a blocked back_forward navigation', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        url: 'https://example.com/page?token=abc#frag',
        src: null,
        id: null,
        name: null,
        reasons: [{ reason: 'unload-listener' }],
        children: [],
      },
    });
    dispatchPageTransition('pageshow', false);

    const onReport = vi.fn();
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      value: sendBeacon,
    });

    reportNotRestoredReasons({
      endpoint: 'https://collector.example/bfcache',
      onReport,
    });

    expect(onReport).toHaveBeenCalledTimes(1);
    const report = onReport.mock.calls[0]?.[0];
    expect(report.restored).toBe(false);
    expect(report.reasons[0]?.reason).toBe('unload-listener');
    expect(report.reasons[0]?.url).toBe('https://example.com/page');
    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });

  it('keeps full URLs when includeUrls is true', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        url: 'https://example.com/page?token=abc#frag',
        reasons: [{ reason: 'masked' }],
        children: [],
      },
    });
    dispatchPageTransition('pageshow', false);
    const onReport = vi.fn();
    reportNotRestoredReasons({ onReport, includeUrls: true });
    expect(onReport.mock.calls[0]?.[0].reasons[0]?.url).toBe(
      'https://example.com/page?token=abc#frag',
    );
  });

  it('falls back to fetch keepalive when sendBeacon fails', async () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: { url: 'https://example.com/', reasons: [], children: [] },
    });
    dispatchPageTransition('pageshow', false);

    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      value: vi.fn(() => false),
    });
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    vi.stubGlobal('fetch', fetchMock);

    reportNotRestoredReasons({ endpoint: 'https://collector.example/bfcache' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      keepalive: true,
    });
  });

  it('honors sampleRate 0', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: { url: 'https://example.com/', reasons: [], children: [] },
    });
    dispatchPageTransition('pageshow', false);
    const skipped = vi.fn();
    reportNotRestoredReasons({ onReport: skipped, sampleRate: 0 });
    expect(skipped).not.toHaveBeenCalled();
  });

  it('waits for pageshow when the document is still loading', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: { url: 'https://example.com/', reasons: [], children: [] },
    });
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'loading',
    });

    const onReport = vi.fn();
    reportNotRestoredReasons({ onReport });
    expect(onReport).not.toHaveBeenCalled();
    dispatchPageTransition('pageshow', false);
    expect(onReport).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'complete',
    });
  });
});
