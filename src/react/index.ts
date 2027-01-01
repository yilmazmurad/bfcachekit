'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  getNotRestoredReasons,
  managedWebSocket,
  onPageHide,
  onRestore,
  wasRestored,
  type ManagedWebSocket,
  type ManagedWebSocketOptions,
  type NotRestoredReasonsResult,
  type PageTransitionCallback,
} from '../index.js';

function subscribeToRestore(onStoreChange: () => void): () => void {
  return onRestore(() => {
    onStoreChange();
  });
}

function getServerRestoredSnapshot(): boolean {
  return false;
}

export function useBfcacheRestore(callback: PageTransitionCallback): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    return onRestore((event) => {
      callbackRef.current(event);
    });
  }, []);
}

export function usePageHide(callback: PageTransitionCallback): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    return onPageHide((event) => {
      callbackRef.current(event);
    });
  }, []);
}

export function useWasRestored(): boolean {
  return useSyncExternalStore(subscribeToRestore, wasRestored, getServerRestoredSnapshot);
}

export function useNotRestoredReasons(): NotRestoredReasonsResult {
  const [result, setResult] = useState<NotRestoredReasonsResult>(() => getNotRestoredReasons());

  useEffect(() => {
    setResult(getNotRestoredReasons());
    return onRestore(() => {
      setResult(getNotRestoredReasons());
    });
  }, []);

  return result;
}

export function useManagedWebSocket(
  urlFactory: () => string | URL,
  options?: ManagedWebSocketOptions,
): ManagedWebSocket | null {
  const [socket, setSocket] = useState<ManagedWebSocket | null>(null);
  const factoryRef = useRef(urlFactory);
  factoryRef.current = urlFactory;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const managed = managedWebSocket(() => factoryRef.current(), optionsRef.current);
    setSocket(managed);
    return () => {
      managed.close();
    };
  }, []);

  return socket;
}
