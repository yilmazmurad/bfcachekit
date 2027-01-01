English | [Türkçe](README.tr.md)

# bfcachekit

`bfcachekit` is a small, zero-dependency TypeScript toolkit for the browser **back/forward cache (bfcache)**.

## What bfcache is and why it matters

When a user leaves a page and later presses Back or Forward, the browser can restore the frozen page from the back/forward cache instead of loading it again. Restores are effectively instant: JavaScript heap, DOM, and scroll position come back as they were.

Pages lose eligibility when they keep bfcache-hostile state alive, including:

- `unload` handlers
- open `WebSocket`, `BroadcastChannel`, WebRTC, or IndexedDB connections
- `Cache-Control: no-store` responses
- in-flight network work at freeze time

Chromium can explain a blocked restore through `PerformanceNavigationTiming.notRestoredReasons`. `bfcachekit` normalizes that tree, reports it, and helps suspend the resources that commonly cause the miss.

## Features

- `onRestore()` / `onPageHide()` wrappers around persisted `pageshow` / `pagehide`
- `wasRestored()` and `getNavigationType()` (`navigate` | `reload` | `back_forward` | `prerender` | `restore`)
- Typed `getNotRestoredReasons()` with flattened frame paths, masking, categories, and English hints
- `reportNotRestoredReasons()` using `sendBeacon` with a `fetch` keepalive fallback
- `auditPage()` plus opt-in `installListenerTracker()`
- `managedWebSocket()`, `managedBroadcastChannel()`, `managedIndexedDB()`, and `suspendable()`
- React hooks on the `bfcachekit/react` subpath
- SSR-safe imports: every export is a no-op or unsupported result when `window` is missing

## Installation

Install from GitHub only:

```bash
npm install github:yilmazmurad/bfcachekit
```

The package builds itself through the `prepare` script during a git install.

## Usage

### Core lifecycle

```ts
import { getNavigationType, onPageHide, onRestore, wasRestored } from 'bfcachekit';

onPageHide(() => {
  // The page is entering bfcache. Close connections here.
});

onRestore(() => {
  // The page came back from bfcache. Reconnect and refresh volatile UI.
  console.log(wasRestored(), getNavigationType());
});
```

### Read why a history navigation was not restored

```ts
import { getNotRestoredReasons } from 'bfcachekit';

const result = getNotRestoredReasons();
if (!result.supported) {
  console.log('notRestoredReasons is not available in this browser');
} else {
  console.log(result.flattened);
  console.log(result.summarize());
}
```

`getNotRestoredReasons()` accepts both the current `{ reason }` object shape and the older `blocked` / string-reason shape. When the API is missing it returns `{ supported: false, ... }` rather than throwing.

### Report blocked restores

```ts
import { reportNotRestoredReasons } from 'bfcachekit';

reportNotRestoredReasons({
  endpoint: '/bfcache-report',
  sampleRate: 0.2,
  onReport(report) {
    console.log(report);
  },
});
```

Reporting runs after a `back_forward` navigation that was **not** restored. URLs are redacted by default (query and hash stripped). Pass `includeUrls: true` only if the collector is allowed to receive full URLs.

Example collector:

```js
// POST /bfcache-report
export default async function handler(request) {
  const report = await request.json();
  console.log(report.reasons);
  return new Response(null, { status: 204 });
}
```

### Audit the current page

```ts
import { auditPage, installListenerTracker } from 'bfcachekit';

installListenerTracker();
console.log(auditPage());
```

`auditPage()` only inspects what JavaScript can see cheaply:

- `window.onunload` / `window.onbeforeunload`
- `unload` / `beforeunload` listeners registered **after** `installListenerTracker()`
- resources opened through this library's managed helpers
- `notRestoredReasons` from the current navigation entry, when present

It does **not** fetch the document to read `Cache-Control`. That header is not exposed on `PerformanceNavigationTiming`. Use server logs or a blocked-restore report (`response-cache-control-no-store`) instead.

### Auto-suspend blocking resources

```ts
import {
  managedBroadcastChannel,
  managedIndexedDB,
  managedWebSocket,
  suspendable,
} from 'bfcachekit';

const socket = managedWebSocket(() => `wss://example.com/live?ts=${Date.now()}`, {
  queueWhileSuspended: true,
});
socket.onmessage = (event) => console.log(event.data);
socket.send('hello');

const channel = managedBroadcastChannel('presence');
channel.postMessage({ type: 'join' });

const db = managedIndexedDB('app', 1, (database) => {
  database.createObjectStore('items');
});
await db.open();

const media = suspendable({
  suspend: () => {
    /* pause players, close custom connections */
  },
  resume: () => {
    /* restore them after bfcache */
  },
});
```

Managed helpers close on persisted `pagehide` and restore on persisted `pageshow`. IndexedDB reopens lazily on the next `open()` and also closes on `versionchange`.

### React

```tsx
import {
  useBfcacheRestore,
  useManagedWebSocket,
  useNotRestoredReasons,
  useWasRestored,
} from 'bfcachekit/react';

export function LivePanel() {
  const restored = useWasRestored();
  const reasons = useNotRestoredReasons();
  const socket = useManagedWebSocket(() => 'wss://example.com/live');

  useBfcacheRestore(() => {
    socket?.reconnect();
  });

  return (
    <p>
      restored={String(restored)} reasons={reasons.flattened.length}
    </p>
  );
}
```

`react` is an optional peer dependency (`>=18`).

## API reference

### Lifecycle

| Export                | Description                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `onRestore(cb)`       | Subscribes to `pageshow` when `event.persisted` is true. Returns an unsubscribe function.          |
| `onPageHide(cb)`      | Subscribes to `pagehide` when `event.persisted` is true. Returns an unsubscribe function.          |
| `wasRestored()`       | `true` after the current document view was restored from bfcache.                                  |
| `getNavigationType()` | `restore` after a bfcache restore; otherwise `navigate`, `reload`, `back_forward`, or `prerender`. |

### Diagnostics

| Export                              | Description                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `getNotRestoredReasons()`           | Normalized tree, flattened reasons with frame path/url/src/id/name, `masked`, and `summarize()`.     |
| `reportNotRestoredReasons(options)` | Sends a compact JSON report after a blocked history navigation.                                      |
| `auditPage()`                       | Runtime self-check of cheap, JS-visible blockers.                                                    |
| `installListenerTracker()`          | Patches `window.addEventListener` / `removeEventListener` so `auditPage()` can see unload listeners. |

`summarize()` groups reasons into `unload-handler`, `network`, `websocket`, `broadcastchannel`, `indexeddb`, `cache-control-no-store`, `webrtc`, `masked`, and `other`.

### Resources

| Export                                       | Description                                                    |
| -------------------------------------------- | -------------------------------------------------------------- |
| `suspendable({ suspend, resume })`           | Generic pagehide/pageshow primitive.                           |
| `managedWebSocket(urlFactory, opts?)`        | Reconnects after restore. Optional send queue while suspended. |
| `managedBroadcastChannel(name)`              | Closes on hide, recreates on restore, rebinds listeners.       |
| `managedIndexedDB(name, version?, upgrade?)` | Closes on hide and `versionchange`, reopens lazily.            |

### React

| Export                                   | Description                                          |
| ---------------------------------------- | ---------------------------------------------------- |
| `useBfcacheRestore(cb)`                  | Runs `cb` after a bfcache restore.                   |
| `usePageHide(cb)`                        | Runs `cb` when the page is frozen into bfcache.      |
| `useWasRestored()`                       | Subscribes to restore state.                         |
| `useNotRestoredReasons()`                | Returns the current normalized reasons object.       |
| `useManagedWebSocket(urlFactory, opts?)` | Creates a managed socket for the component lifetime. |

## Browser support

- `pageshow` / `pagehide` with `persisted` work in modern browsers.
- `PerformanceNavigationTiming.notRestoredReasons` is **Chromium-only**. Other browsers return the unsupported marker.
- Reason strings can change. Prefer `category` and `summarize()` over hard-coding a single token.
- Cross-origin iframes are masked: child reasons may be `null`, and the parent often reports `masked`.

## Testing

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## License

MIT © Murat Yılmaz
