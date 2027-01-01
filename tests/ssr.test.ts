/**
 * @vitest-environment node
 */
import { describe, expect, it } from 'vitest';
import {
  auditPage,
  getNavigationType,
  getNotRestoredReasons,
  installListenerTracker,
  managedBroadcastChannel,
  managedIndexedDB,
  managedWebSocket,
  onPageHide,
  onRestore,
  reportNotRestoredReasons,
  suspendable,
  wasRestored,
} from '../src/index.js';

describe('SSR safety', () => {
  it('can be imported and called without window', async () => {
    expect(typeof window).toBe('undefined');
    expect(wasRestored()).toBe(false);
    expect(getNavigationType()).toBe('navigate');
    expect(onRestore(() => undefined)()).toBeUndefined();
    expect(onPageHide(() => undefined)()).toBeUndefined();

    const reasons = getNotRestoredReasons();
    expect(reasons.supported).toBe(false);

    reportNotRestoredReasons({ onReport: () => undefined });
    expect(installListenerTracker()()).toBeUndefined();
    expect(auditPage().findings).toEqual([]);

    const resource = suspendable({
      suspend: () => undefined,
      resume: () => undefined,
    });
    resource.dispose();

    const socket = managedWebSocket(() => 'wss://example.com');
    socket.send('x');
    socket.close();

    const channel = managedBroadcastChannel('ssr');
    channel.postMessage('x');
    channel.close();

    const db = managedIndexedDB('ssr-db');
    await expect(db.open()).rejects.toThrow(/not available/i);
    db.close();
  });
});
