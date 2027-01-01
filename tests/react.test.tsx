import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
  useBfcacheRestore,
  useManagedWebSocket,
  useNotRestoredReasons,
  usePageHide,
  useWasRestored,
} from '../src/react/index.js';
import { dispatchPageTransition, mockNavigationEntry } from './helpers.js';

function RestoreProbe() {
  const restored = useWasRestored();
  const [count, setCount] = useState(0);
  useBfcacheRestore(() => {
    setCount((value) => value + 1);
  });
  usePageHide(() => {
    setCount((value) => value + 10);
  });
  return (
    <div>
      <span data-testid="restored">{String(restored)}</span>
      <span data-testid="count">{count}</span>
    </div>
  );
}

function ReasonsProbe() {
  const reasons = useNotRestoredReasons();
  return <span data-testid="supported">{String(reasons.supported)}</span>;
}

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  url: string;
  readyState = FakeWebSocket.OPEN;
  bufferedAmount = 0;
  binaryType: BinaryType = 'blob';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor(url: string) {
    this.url = url;
  }
  send(): void {
    return undefined;
  }
  close(): void {
    this.readyState = FakeWebSocket.CLOSED;
  }
  addEventListener(): void {
    return undefined;
  }
  removeEventListener(): void {
    return undefined;
  }
}

function SocketProbe() {
  const socket = useManagedWebSocket(() => 'wss://example.com/react');
  return <span data-testid="socket">{socket ? socket.url : 'pending'}</span>;
}

describe('React hooks', () => {
  it('updates restore state and runs restore/pagehide callbacks', () => {
    render(<RestoreProbe />);
    expect(screen.getByTestId('restored').textContent).toBe('false');

    act(() => {
      dispatchPageTransition('pagehide', true);
    });
    expect(screen.getByTestId('count').textContent).toBe('10');

    act(() => {
      dispatchPageTransition('pageshow', true);
    });
    expect(screen.getByTestId('restored').textContent).toBe('true');
    expect(screen.getByTestId('count').textContent).toBe('11');
  });

  it('exposes notRestoredReasons to components', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        url: 'https://example.com/',
        reasons: [{ reason: 'websocket' }],
        children: [],
      },
    });
    render(<ReasonsProbe />);
    expect(screen.getByTestId('supported').textContent).toBe('true');
    act(() => {
      dispatchPageTransition('pageshow', true);
    });
    expect(screen.getByTestId('supported').textContent).toBe('true');
  });

  it('creates and cleans up a managed WebSocket', async () => {
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: FakeWebSocket,
    });
    const view = render(<SocketProbe />);
    expect(await screen.findByTestId('socket')).toHaveProperty(
      'textContent',
      'wss://example.com/react',
    );
    view.unmount();
  });
});
