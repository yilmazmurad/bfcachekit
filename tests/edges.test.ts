import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  auditPage,
  installListenerTracker,
  isListenerTrackerInstalled,
  managedBroadcastChannel,
  managedIndexedDB,
  managedWebSocket,
  reportNotRestoredReasons,
} from '../src/index.js';
import { getDocument } from '../src/env.js';
import { infoForReason } from '../src/hints.js';
import { getNavigationEntry, isDocumentPrerendering } from '../src/navigation.js';
import { getNotRestoredReasons, summarizeReasons } from '../src/reasons.js';
import { redactUrl } from '../src/url.js';
import { dispatchPageTransition, mockNavigationEntry } from './helpers.js';

class EdgeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: EdgeWebSocket[] = [];

  url: string;
  readyState = EdgeWebSocket.CONNECTING;
  bufferedAmount = 4;
  binaryType: BinaryType = 'blob';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  constructor(url: string) {
    this.url = url;
    EdgeWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = EdgeWebSocket.OPEN;
      this.onopen?.(new Event('open'));
    });
  }

  send(): void {
    return undefined;
  }

  close(): void {
    this.readyState = EdgeWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close'));
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.get(type)?.delete(listener);
  }

  emitMessage(data: unknown): void {
    const event = new MessageEvent('message', { data });
    this.onmessage?.(event);
    for (const listener of this.listeners.get('message') ?? []) {
      if (typeof listener === 'function') {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  }

  emitError(): void {
    this.onerror?.(new Event('error'));
  }
}

class EdgeBroadcastChannel {
  name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  closed = false;
  listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  constructor(name: string) {
    this.name = name;
  }

  postMessage(): void {
    return undefined;
  }

  close(): void {
    this.closed = true;
  }

  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void {
    this.listeners.get(type)?.delete(listener);
  }
}

describe('edge cases for coverage and defensive branches', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exercises managed WebSocket events, listeners, and reconnect', async () => {
    EdgeWebSocket.instances = [];
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: EdgeWebSocket,
    });

    const socket = managedWebSocket(() => 'wss://example.com/edge', { binaryType: 'arraybuffer' });
    const seen: string[] = [];
    socket.onopen = () => {
      seen.push('open');
    };
    socket.onmessage = (event) => {
      seen.push(String(event.data));
    };
    socket.onclose = () => {
      seen.push('close');
    };
    socket.onerror = () => {
      seen.push('error');
    };
    const listener = vi.fn();
    socket.addEventListener('message', listener);
    socket.binaryType = 'arraybuffer';
    expect(socket.bufferedAmount).toBe(4);
    expect(socket.binaryType).toBe('arraybuffer');

    await Promise.resolve();
    EdgeWebSocket.instances[0]?.emitMessage('hello');
    EdgeWebSocket.instances[0]?.emitError();
    expect(seen).toContain('hello');
    expect(seen).toContain('error');
    expect(listener).toHaveBeenCalled();

    socket.removeEventListener('message', listener);
    socket.reconnect();
    dispatchPageTransition('pagehide', true);
    socket.close();
    dispatchPageTransition('pageshow', true);
    expect(socket.readyState).toBe(EdgeWebSocket.CLOSED);
  });

  it('returns a stub WebSocket when the constructor is missing', () => {
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: undefined,
    });
    const socket = managedWebSocket(() => 'wss://example.com/missing');
    socket.send('x');
    socket.close();
    socket.reconnect();
    expect(socket.readyState).toBe(3);
  });

  it('exercises BroadcastChannel listeners and user close', () => {
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: EdgeBroadcastChannel,
    });
    const channel = managedBroadcastChannel('edge');
    const listener = vi.fn();
    channel.addEventListener('message', listener);
    channel.removeEventListener('message', listener);
    channel.onmessageerror = () => undefined;
    channel.close();
    dispatchPageTransition('pageshow', true);
    expect(() => channel.postMessage('x')).toThrow(/closed/i);

    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: undefined,
    });
    const stub = managedBroadcastChannel('missing');
    stub.postMessage('x');
    stub.close();
  });

  it('handles IndexedDB resume, close events, and open failures', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: new IDBFactory(),
    });
    const manager = managedIndexedDB('edge-db');
    const db = await manager.open();
    db.close();
    dispatchPageTransition('pagehide', true);
    dispatchPageTransition('pageshow', true);
    const reopened = await manager.open();
    expect(reopened.name).toBe('edge-db');
    manager.close();

    const failing = {
      open() {
        const request = {
          result: null,
          error: new Error('open failed'),
          onupgradeneeded: null as ((event: Event) => void) | null,
          onsuccess: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onblocked: null as (() => void) | null,
        };
        queueMicrotask(() => {
          request.onblocked?.();
          request.onerror?.();
        });
        return request;
      },
    };
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: failing,
    });
    const broken = managedIndexedDB('broken-db', 1);
    await expect(broken.open()).rejects.toThrow(/open failed/);
  });

  it('covers reporting fallbacks, sampling, and missing handlers', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: { url: 'https://example.com/', reasons: [], children: [] },
    });
    dispatchPageTransition('pageshow', false);

    reportNotRestoredReasons({});

    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      value: () => {
        throw new Error('beacon failed');
      },
    });
    const fetchMock = vi.fn(() => Promise.reject(new Error('network')));
    vi.stubGlobal('fetch', fetchMock);
    reportNotRestoredReasons({ endpoint: 'https://collector.example/bfcache' });
    expect(fetchMock).toHaveBeenCalled();

    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const skipped = vi.fn();
    reportNotRestoredReasons({ onReport: skipped, sampleRate: 0.2 });
    expect(skipped).not.toHaveBeenCalled();

    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const accepted = vi.fn();
    reportNotRestoredReasons({ onReport: accepted, sampleRate: 0.2 });
    expect(accepted).toHaveBeenCalledTimes(1);
  });

  it('covers remaining parser, URL, audit, and helper branches', () => {
    expect(getDocument()).toBe(document);
    expect(infoForReason('websocket').category).toBe('websocket');
    expect(redactUrl('http://[', false)).toBe('http://[');
    expect(isDocumentPrerendering()).toBe(false);

    const original = performance.getEntriesByType;
    Object.defineProperty(performance, 'getEntriesByType', {
      configurable: true,
      value: undefined,
    });
    expect(getNavigationEntry()).toBeUndefined();
    performance.getEntriesByType = original;

    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        toJSON() {
          throw new Error('bad json');
        },
        url: 'https://example.com/',
        reasons: [{ reason: 'websocket' }, { reason: 'websocket' }],
        children: [
          {
            url: 'https://example.com/named',
            name: 'named-frame',
            reasons: [],
            children: [],
          },
        ],
      },
    });
    const result = getNotRestoredReasons();
    expect(result.flattened[1]?.path).toEqual([]);
    expect(summarizeReasons(result.flattened)[0]?.count).toBe(2);

    const uninstall = installListenerTracker();
    expect(isListenerTrackerInstalled()).toBe(true);
    expect(installListenerTracker()).toBeTypeOf('function');
    window.addEventListener('click', null as unknown as EventListener);
    uninstall();
    expect(auditPage().listenerTrackerInstalled).toBe(false);
  });
});
