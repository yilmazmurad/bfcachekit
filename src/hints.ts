export type ReasonCategory =
  | 'unload-handler'
  | 'network'
  | 'websocket'
  | 'broadcastchannel'
  | 'indexeddb'
  | 'cache-control-no-store'
  | 'webrtc'
  | 'masked'
  | 'other';

export interface ReasonInfo {
  category: ReasonCategory;
  hint: string;
}

const REASON_INFO: Record<string, ReasonInfo> = {
  'unload-listener': {
    category: 'unload-handler',
    hint: 'Remove the unload event listener. Use pagehide or visibilitychange instead so the page can enter the back/forward cache.',
  },
  'unload-handler': {
    category: 'unload-handler',
    hint: 'Remove the unload event handler. Use pagehide or visibilitychange instead so the page can enter the back/forward cache.',
  },
  'beforeunload-listener': {
    category: 'unload-handler',
    hint: 'Avoid beforeunload unless a leave-confirmation is required. It can reduce bfcache eligibility in some browsers.',
  },
  fetch: {
    category: 'network',
    hint: 'An in-flight fetch was cancelled while the page was unloading. Abort or finish outstanding fetches before navigation when possible.',
  },
  'outstanding-network-request': {
    category: 'network',
    hint: 'The page still had outstanding network requests while unloading. Finish or abort them before the user leaves.',
  },
  navigating: {
    category: 'network',
    hint: 'A navigation was still in progress while the page was unloading, so the document was not in a salvageable state.',
  },
  'navigation-canceled': {
    category: 'network',
    hint: 'The navigation was cancelled with window.stop(), which can prevent the document from being stored in bfcache.',
  },
  'navigation-failure': {
    category: 'network',
    hint: 'The original navigation failed and produced an error document, which is not stored in bfcache.',
  },
  'parser-aborted': {
    category: 'network',
    hint: 'HTML parsing never finished, so the incomplete document could not be stored in bfcache.',
  },
  'request-method-not-get': {
    category: 'network',
    hint: 'The document was created from a non-GET request. Prefer GET for pages that should be restorable from history.',
  },
  'response-auth-required': {
    category: 'network',
    hint: 'The document response required HTTP authentication, which blocks bfcache.',
  },
  'response-keep-alive': {
    category: 'network',
    hint: 'The document response included a Keep-Alive header, which can block bfcache in some browsers.',
  },
  'response-scheme-not-http-or-https': {
    category: 'network',
    hint: 'The document URL scheme was not HTTP or HTTPS, so the page is not eligible for bfcache.',
  },
  'response-status-not-ok': {
    category: 'network',
    hint: 'The document response status was not OK, so the page is not stored in bfcache.',
  },
  websocket: {
    category: 'websocket',
    hint: 'Close WebSocket connections on pagehide and reopen them when the page is restored from bfcache.',
  },
  'websocket-used-with-cache-control-no-store': {
    category: 'websocket',
    hint: 'This no-store page used a WebSocket. Avoid WebSockets on sensitive no-store pages, or accept that bfcache will be blocked.',
  },
  'broadcastchannel-message': {
    category: 'broadcastchannel',
    hint: 'Close BroadcastChannel instances on pagehide. A message received while frozen can evict the page from bfcache.',
  },
  broadcastchannel: {
    category: 'broadcastchannel',
    hint: 'Close BroadcastChannel connections on pagehide and recreate them after a bfcache restore.',
  },
  idbversionchangeevent: {
    category: 'indexeddb',
    hint: 'Close IndexedDB connections when a versionchange event fires, and close them on pagehide so upgrades are not blocked.',
  },
  indexeddb: {
    category: 'indexeddb',
    hint: 'Close IndexedDB connections on pagehide. Open transactions or versionchange blockers prevent bfcache.',
  },
  'response-cache-control-no-store': {
    category: 'cache-control-no-store',
    hint: 'The main document was served with Cache-Control: no-store. bfcache for no-store pages is limited and may still be blocked when sensitive APIs were used.',
  },
  'response-cache-control-no-cache': {
    category: 'cache-control-no-store',
    hint: 'The main document was served with Cache-Control: no-cache, which can prevent bfcache in some browsers.',
  },
  rtc: {
    category: 'webrtc',
    hint: 'Close RTCPeerConnection and RTCDataChannel instances on pagehide. Open WebRTC connections block bfcache.',
  },
  webrtc: {
    category: 'webrtc',
    hint: 'Close RTCPeerConnection and RTCDataChannel instances on pagehide. Open WebRTC connections block bfcache.',
  },
  'rtc-used-with-cache-control-no-store': {
    category: 'webrtc',
    hint: 'This no-store page used WebRTC. Avoid RTCPeerConnection on sensitive no-store pages, or accept that bfcache will be blocked.',
  },
  masked: {
    category: 'masked',
    hint: 'The exact reason is hidden for privacy. A cross-origin iframe or a user-agent-specific condition blocked bfcache.',
  },
  lock: {
    category: 'other',
    hint: 'Web Locks were still held while unloading. Release locks before the page is frozen.',
  },
  'related-active-contents': {
    category: 'other',
    hint: 'Another browsing context still holds a reference to this page, for example after duplicating a tab.',
  },
  'non-trivial-browsing-context-group': {
    category: 'other',
    hint: 'The browsing context group has more than one top-level context, which can block bfcache.',
  },
  mediastream: {
    category: 'other',
    hint: 'A MediaStreamTrack was still live while unloading. Stop capture tracks on pagehide.',
  },
  'audio-capture': {
    category: 'other',
    hint: 'The page requested audio capture with getUserMedia, which can block bfcache.',
  },
  'video-capture': {
    category: 'other',
    hint: 'The page requested video capture with getUserMedia, which can block bfcache.',
  },
  webtransport: {
    category: 'network',
    hint: 'Close WebTransport connections on pagehide and reopen them after restore.',
  },
  'webtransport-used-with-cache-control-no-store': {
    category: 'network',
    hint: 'This no-store page used WebTransport, which can block bfcache even after the connection is closed.',
  },
  sharedworker: {
    category: 'other',
    hint: 'The document owns a SharedWorker. Disconnect shared workers on pagehide when possible.',
  },
  plugins: {
    category: 'other',
    hint: 'The document contains plugins, which are not compatible with bfcache.',
  },
};

const DEFAULT_HINT =
  'This reason blocked the back/forward cache. Check the frame path and remove or suspend the related API before pagehide.';

export function categorizeReason(reason: string): ReasonCategory {
  const known = REASON_INFO[reason];
  if (known) {
    return known.category;
  }

  const normalized = reason.toLowerCase();
  if (normalized.includes('unload')) {
    return 'unload-handler';
  }
  if (normalized.includes('websocket')) {
    return 'websocket';
  }
  if (normalized.includes('broadcast')) {
    return 'broadcastchannel';
  }
  if (normalized.includes('indexeddb') || normalized.includes('idb')) {
    return 'indexeddb';
  }
  if (normalized.includes('cache-control') || normalized.includes('no-store')) {
    return 'cache-control-no-store';
  }
  if (normalized.includes('rtc') || normalized.includes('webrtc')) {
    return 'webrtc';
  }
  if (normalized.includes('masked')) {
    return 'masked';
  }
  if (
    normalized.includes('fetch') ||
    normalized.includes('network') ||
    normalized.includes('response-') ||
    normalized.includes('navigation')
  ) {
    return 'network';
  }
  return 'other';
}

export function hintForReason(reason: string): string {
  return REASON_INFO[reason]?.hint ?? DEFAULT_HINT;
}

export function infoForReason(reason: string): ReasonInfo {
  return {
    category: categorizeReason(reason),
    hint: hintForReason(reason),
  };
}
