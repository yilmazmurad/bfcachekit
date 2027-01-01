import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  managedBroadcastChannel,
  managedIndexedDB,
  managedWebSocket,
  suspendable,
} from '../src/index.js';
import { dispatchPageTransition } from './helpers.js';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  url: string;
  protocol: string;
  readyState = FakeWebSocket.CONNECTING;
  bufferedAmount = 0;
  binaryType: BinaryType = 'blob';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  sent: unknown[] = [];
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  constructor(url: string, protocols?: string | string[]) {
    this.url = url;
    this.protocol = Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? '');
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = FakeWebSocket.OPEN;
      const event = new Event('open');
      this.onopen?.(event);
      this.emit('open', event);
    });
  }

  send(data: unknown): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
    const event = new CloseEvent('close');
    this.onclose?.(event);
    this.emit('close', event);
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

  emit(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) {
      if (typeof listener === 'function') {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  }
}

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  closed = false;
  posted: unknown[] = [];
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(message: unknown): void {
    if (this.closed) {
      throw new DOMException('closed', 'InvalidStateError');
    }
    this.posted.push(message);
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

  receive(data: unknown): void {
    const event = new MessageEvent('message', { data });
    this.onmessage?.(event);
  }
}

describe('resource helpers', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    FakeBroadcastChannel.instances = [];
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: FakeWebSocket,
    });
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      configurable: true,
      value: FakeBroadcastChannel,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('suspends and resumes a generic suspendable resource', () => {
    const suspend = vi.fn();
    const resume = vi.fn();
    const resource = suspendable({ suspend, resume });

    dispatchPageTransition('pagehide', true);
    expect(suspend).toHaveBeenCalledTimes(1);
    dispatchPageTransition('pageshow', true);
    expect(resume).toHaveBeenCalledTimes(1);

    resource.dispose();
    dispatchPageTransition('pagehide', true);
    expect(suspend).toHaveBeenCalledTimes(1);
  });

  it('closes a managed WebSocket on pagehide and reconnects on restore', async () => {
    const socket = managedWebSocket(() => 'wss://example.com/socket');
    await Promise.resolve();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(socket.readyState).toBe(FakeWebSocket.OPEN);

    const messages: unknown[] = [];
    socket.onmessage = (event) => {
      messages.push(event.data);
    };
    socket.send('hello');
    expect(FakeWebSocket.instances[0]?.sent).toEqual(['hello']);

    dispatchPageTransition('pagehide', true);
    expect(FakeWebSocket.instances[0]?.readyState).toBe(FakeWebSocket.CLOSED);

    dispatchPageTransition('pageshow', true);
    await Promise.resolve();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(socket.url).toBe('wss://example.com/socket');

    socket.close();
    dispatchPageTransition('pageshow', true);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(messages).toEqual([]);
  });

  it('queues WebSocket sends while connecting and optionally while suspended', async () => {
    const socket = managedWebSocket(() => new URL('wss://example.com/queue'), {
      queueWhileSuspended: true,
      protocols: 'chat',
    });
    socket.send('queued-connect');
    await Promise.resolve();
    expect(FakeWebSocket.instances[0]?.sent).toEqual(['queued-connect']);

    dispatchPageTransition('pagehide', true);
    socket.send('queued-suspend');
    dispatchPageTransition('pageshow', true);
    await Promise.resolve();
    expect(FakeWebSocket.instances[1]?.sent).toEqual(['queued-suspend']);
    socket.close();
  });

  it('throws when sending on a closed unmanaged socket', async () => {
    const socket = managedWebSocket(() => 'wss://example.com/closed');
    await Promise.resolve();
    socket.close();
    expect(() => socket.send('nope')).toThrow(/not open/i);
  });

  it('closes and reopens a managed BroadcastChannel around bfcache', () => {
    const channel = managedBroadcastChannel('room');
    const received: unknown[] = [];
    channel.onmessage = (event) => {
      received.push(event.data);
    };
    channel.postMessage('ping');
    expect(FakeBroadcastChannel.instances[0]?.posted).toEqual(['ping']);

    dispatchPageTransition('pagehide', true);
    expect(FakeBroadcastChannel.instances[0]?.closed).toBe(true);
    expect(() => channel.postMessage('nope')).toThrow(/closed/i);

    dispatchPageTransition('pageshow', true);
    expect(FakeBroadcastChannel.instances).toHaveLength(2);
    FakeBroadcastChannel.instances[1]?.receive('pong');
    expect(received).toEqual(['pong']);
    channel.close();
  });
});

describe('managedIndexedDB', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: new IDBFactory(),
    });
  });

  it('opens, closes on pagehide, and reopens lazily', async () => {
    const manager = managedIndexedDB('bfcachekit-db', 1, (db) => {
      db.createObjectStore('items');
    });

    const first = await manager.open();
    expect(first.name).toBe('bfcachekit-db');
    expect(await manager.open()).toBe(first);

    dispatchPageTransition('pagehide', true);
    const second = await manager.open();
    expect(second).not.toBe(first);

    manager.close();
    await expect(manager.open()).rejects.toThrow(/closed/i);
  });

  it('closes the connection when a versionchange event fires', async () => {
    const manager = managedIndexedDB('bfcachekit-upgrade', 1, (db) => {
      db.createObjectStore('items');
    });
    const db = await manager.open();

    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('bfcachekit-upgrade', 2);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.close();
        resolve();
      };
    });

    const reopened = await manager.open();
    expect(reopened).not.toBe(db);
    manager.close();
  });
});
