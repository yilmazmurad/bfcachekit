import { isBrowser } from './env.js';
import { suspendable } from './suspendable.js';

export interface ManagedBroadcastChannel {
  readonly name: string;
  onmessage: ((event: MessageEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage: (message: unknown) => void;
  close: () => void;
  addEventListener: BroadcastChannel['addEventListener'];
  removeEventListener: BroadcastChannel['removeEventListener'];
}

function createStub(name: string): ManagedBroadcastChannel {
  return {
    name,
    onmessage: null,
    onmessageerror: null,
    postMessage: () => undefined,
    close: () => undefined,
    addEventListener: (() => undefined) as BroadcastChannel['addEventListener'],
    removeEventListener: (() => undefined) as BroadcastChannel['removeEventListener'],
  };
}

export function managedBroadcastChannel(name: string): ManagedBroadcastChannel {
  if (!isBrowser() || typeof BroadcastChannel === 'undefined') {
    return createStub(name);
  }

  let channel: BroadcastChannel | null = null;
  let closedByUser = false;
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  const managed: ManagedBroadcastChannel = {
    name,
    onmessage: null,
    onmessageerror: null,
    postMessage(message) {
      if (!channel) {
        throw new DOMException('BroadcastChannel is closed', 'InvalidStateError');
      }
      channel.postMessage(message);
    },
    close() {
      closedByUser = true;
      channel?.close();
      channel = null;
    },
    addEventListener: ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      channel?.addEventListener(type, listener, options);
    }) as BroadcastChannel['addEventListener'],
    removeEventListener: ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ) => {
      listeners.get(type)?.delete(listener);
      channel?.removeEventListener(type, listener, options);
    }) as BroadcastChannel['removeEventListener'],
  };

  function attach(next: BroadcastChannel): void {
    next.onmessage = (event) => {
      managed.onmessage?.(event);
    };
    next.onmessageerror = (event) => {
      managed.onmessageerror?.(event);
    };
    for (const [type, set] of listeners) {
      for (const listener of set) {
        next.addEventListener(type, listener);
      }
    }
  }

  function open(): void {
    if (closedByUser) {
      return;
    }
    channel = new BroadcastChannel(name);
    attach(channel);
  }

  suspendable(
    {
      suspend() {
        channel?.close();
        channel = null;
      },
      resume() {
        if (!closedByUser) {
          open();
        }
      },
    },
    {
      kind: 'broadcastchannel',
      id: name,
      isOpen: () => channel !== null,
    },
  );

  open();
  return managed;
}
