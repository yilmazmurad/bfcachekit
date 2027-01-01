import { isBrowser } from './env.js';
import { suspendable } from './suspendable.js';

export type WebSocketPayload = string | ArrayBufferLike | Blob | ArrayBufferView;

export interface ManagedWebSocketOptions {
  protocols?: string | string[];
  queueWhileSuspended?: boolean;
  binaryType?: BinaryType;
}

export interface ManagedWebSocket {
  readonly url: string;
  readonly readyState: number;
  readonly bufferedAmount: number;
  binaryType: BinaryType;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send: (data: WebSocketPayload) => void;
  close: (code?: number, reason?: string) => void;
  reconnect: () => void;
  addEventListener: WebSocket['addEventListener'];
  removeEventListener: WebSocket['removeEventListener'];
}

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

function createStub(): ManagedWebSocket {
  return {
    url: '',
    readyState: CLOSED,
    bufferedAmount: 0,
    binaryType: 'blob',
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: () => undefined,
    close: () => undefined,
    reconnect: () => undefined,
    addEventListener: (() => undefined) as WebSocket['addEventListener'],
    removeEventListener: (() => undefined) as WebSocket['removeEventListener'],
  };
}

function resolveUrl(urlFactory: () => string | URL): string {
  const value = urlFactory();
  return typeof value === 'string' ? value : value.toString();
}

export function managedWebSocket(
  urlFactory: () => string | URL,
  options: ManagedWebSocketOptions = {},
): ManagedWebSocket {
  if (!isBrowser() || typeof WebSocket === 'undefined') {
    return createStub();
  }

  let socket: WebSocket | null = null;
  let closedByUser = false;
  let suspended = false;
  let currentUrl = '';
  const queued: WebSocketPayload[] = [];
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  const managed: ManagedWebSocket = {
    get url() {
      return currentUrl;
    },
    get readyState() {
      return socket?.readyState ?? (suspended ? CLOSED : CONNECTING);
    },
    get bufferedAmount() {
      return socket?.bufferedAmount ?? 0;
    },
    get binaryType() {
      return socket?.binaryType ?? options.binaryType ?? 'blob';
    },
    set binaryType(value: BinaryType) {
      if (socket) {
        socket.binaryType = value;
      }
    },
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send(data) {
      if (socket && socket.readyState === OPEN) {
        socket.send(data);
        return;
      }
      const canQueue =
        (socket && socket.readyState === CONNECTING) ||
        (suspended && options.queueWhileSuspended === true);
      if (canQueue) {
        queued.push(data);
        return;
      }
      throw new DOMException('WebSocket is not open', 'InvalidStateError');
    },
    close(code, reason) {
      closedByUser = true;
      suspended = false;
      queued.length = 0;
      socket?.close(code, reason);
    },
    reconnect() {
      closedByUser = false;
      connect();
    },
    addEventListener: ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      opts?: boolean | AddEventListenerOptions,
    ) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      socket?.addEventListener(type, listener, opts);
    }) as WebSocket['addEventListener'],
    removeEventListener: ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      opts?: boolean | EventListenerOptions,
    ) => {
      listeners.get(type)?.delete(listener);
      socket?.removeEventListener(type, listener, opts);
    }) as WebSocket['removeEventListener'],
  };

  function attach(next: WebSocket): void {
    next.binaryType = options.binaryType ?? managed.binaryType;
    next.onopen = (event) => {
      flushQueue();
      managed.onopen?.(event);
    };
    next.onmessage = (event) => {
      managed.onmessage?.(event);
    };
    next.onclose = (event) => {
      managed.onclose?.(event);
    };
    next.onerror = (event) => {
      managed.onerror?.(event);
    };
    for (const [type, set] of listeners) {
      for (const listener of set) {
        next.addEventListener(type, listener);
      }
    }
  }

  function flushQueue(): void {
    if (!socket || socket.readyState !== OPEN) {
      return;
    }
    while (queued.length > 0) {
      const item = queued.shift();
      if (item !== undefined) {
        socket.send(item);
      }
    }
  }

  function connect(): void {
    if (closedByUser) {
      return;
    }
    if (socket && (socket.readyState === CONNECTING || socket.readyState === OPEN)) {
      return;
    }
    currentUrl = resolveUrl(urlFactory);
    socket =
      options.protocols === undefined
        ? new WebSocket(currentUrl)
        : new WebSocket(currentUrl, options.protocols);
    attach(socket);
  }

  suspendable(
    {
      suspend() {
        suspended = true;
        if (socket && socket.readyState !== CLOSED && socket.readyState !== CLOSING) {
          socket.close(1000, 'bfcache');
        }
      },
      resume() {
        if (closedByUser) {
          return;
        }
        suspended = false;
        connect();
      },
    },
    {
      kind: 'websocket',
      id: 'managed-websocket',
      isOpen: () =>
        !closedByUser &&
        (suspended || socket?.readyState === OPEN || socket?.readyState === CONNECTING),
    },
  );

  connect();
  return managed;
}
