import { describe, expect, it } from 'vitest';
import { auditPage, installListenerTracker, managedBroadcastChannel } from '../src/index.js';
import { mockNavigationEntry } from './helpers.js';

class FakeBroadcastChannel {
  name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  constructor(name: string) {
    this.name = name;
  }
  postMessage(): void {
    return undefined;
  }
  close(): void {
    return undefined;
  }
  addEventListener(): void {
    return undefined;
  }
  removeEventListener(): void {
    return undefined;
  }
}

describe('auditPage', () => {
  it('detects property handlers and documents cache-control limits', () => {
    window.onunload = () => undefined;
    window.onbeforeunload = () => undefined;
    const result = auditPage();
    expect(result.cacheControlDetectable).toBe(false);
    expect(result.findings.some((finding) => finding.id === 'window-onunload')).toBe(true);
    expect(result.findings.some((finding) => finding.id === 'window-onbeforeunload')).toBe(true);
    expect(result.findings.some((finding) => finding.id === 'cache-control-not-detectable')).toBe(
      true,
    );
    expect(result.listenerTrackerInstalled).toBe(false);
  });

  it('tracks unload listeners only after installListenerTracker()', () => {
    const handler = (): void => undefined;
    window.addEventListener('unload', handler);
    expect(auditPage().findings.some((finding) => finding.id === 'unload-listeners')).toBe(false);

    const uninstall = installListenerTracker();
    window.addEventListener('unload', handler);
    window.addEventListener('beforeunload', handler);
    const audited = auditPage();
    expect(audited.listenerTrackerInstalled).toBe(true);
    expect(audited.findings.some((finding) => finding.id === 'unload-listeners')).toBe(true);
    expect(audited.findings.some((finding) => finding.id === 'beforeunload-listeners')).toBe(true);

    window.removeEventListener('unload', handler);
    window.removeEventListener('beforeunload', handler);
    uninstall();
    window.removeEventListener('unload', handler);
  });

  it('reports open tracked resources and notRestoredReasons findings', () => {
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: FakeBroadcastChannel,
    });
    managedBroadcastChannel('audit-channel');
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        url: 'https://example.com/',
        reasons: [{ reason: 'websocket' }],
        children: [],
      },
    });

    const result = auditPage();
    expect(result.trackedResources.some((resource) => resource.kind === 'broadcastchannel')).toBe(
      true,
    );
    expect(result.findings.some((finding) => finding.id === 'open-broadcastchannel')).toBe(true);
    expect(result.findings.some((finding) => finding.id === 'not-restored-reasons')).toBe(true);
  });
});
