import { describe, expect, it } from 'vitest';
import {
  categorizeReason,
  getNotRestoredReasons,
  hintForReason,
  normalizeNotRestoredReasons,
} from '../src/index.js';
import { mockNavigationEntry } from './helpers.js';

const nestedTree = {
  url: 'https://example.com/app?secret=1#hash',
  src: null,
  id: null,
  name: null,
  reasons: [{ reason: 'unload-listener' }],
  children: [
    {
      url: 'https://example.com/frame',
      src: './child.html',
      id: 'child',
      name: 'child-frame',
      reasons: [{ reason: 'websocket' }],
      children: [
        {
          url: 'https://example.com/nested',
          src: './nested.html',
          id: null,
          name: null,
          reasons: ['idbversionchangeevent'],
          children: [],
        },
      ],
    },
  ],
};

describe('notRestoredReasons parsing', () => {
  it('returns an unsupported marker when the API is missing', () => {
    mockNavigationEntry({ type: 'back_forward' });
    const result = getNotRestoredReasons();
    expect(result.supported).toBe(false);
    expect(result.flattened).toEqual([]);
    expect(result.summarize()).toEqual([]);
  });

  it('returns an empty supported result when reasons are null', () => {
    mockNavigationEntry({ type: 'back_forward', notRestoredReasons: null });
    const result = getNotRestoredReasons();
    expect(result.supported).toBe(true);
    expect(result.tree).toBeNull();
    expect(result.flattened).toEqual([]);
  });

  it('flattens nested iframe trees and maps categories with hints', () => {
    mockNavigationEntry({ type: 'back_forward', notRestoredReasons: nestedTree });
    const result = getNotRestoredReasons();

    expect(result.supported).toBe(true);
    expect(result.masked).toBe(false);
    expect(result.flattened.map((item) => item.reason)).toEqual([
      'unload-listener',
      'websocket',
      'idbversionchangeevent',
    ]);
    expect(result.flattened[0]?.category).toBe('unload-handler');
    expect(result.flattened[1]?.path).toEqual(['#child']);
    expect(result.flattened[1]?.id).toBe('child');
    expect(result.flattened[2]?.path).toEqual(['#child', './nested.html']);
    expect(result.flattened[0]?.hint).toMatch(/unload/i);

    const summary = result.summarize();
    expect(summary.map((group) => group.category)).toEqual([
      'unload-handler',
      'websocket',
      'indexeddb',
    ]);
  });

  it('marks masked frames and records a masked reason for hidden children', () => {
    mockNavigationEntry({
      type: 'back_forward',
      notRestoredReasons: {
        url: 'https://example.com/',
        src: null,
        id: null,
        name: null,
        reasons: [{ reason: 'masked' }],
        children: [
          {
            url: null,
            src: 'https://ads.example/',
            id: 'ad',
            name: 'ad',
            reasons: null,
            children: [],
          },
        ],
      },
    });

    const result = getNotRestoredReasons();
    expect(result.masked).toBe(true);
    expect(result.flattened.some((item) => item.reason === 'masked')).toBe(true);
    expect(result.flattened.some((item) => item.path.includes('#ad'))).toBe(true);
  });

  it('accepts the older blocked/string-reason shape and toJSON instances', () => {
    const legacy = {
      blocked: true,
      url: 'https://example.com/legacy',
      src: '',
      id: '',
      name: '',
      reasons: ['unload-handler', 'response-cache-control-no-store'],
      children: [],
      toJSON() {
        return {
          blocked: true,
          url: 'https://example.com/legacy',
          src: '',
          id: '',
          name: '',
          reasons: ['unload-handler', 'response-cache-control-no-store'],
          children: [],
        };
      },
    };

    mockNavigationEntry({ type: 'reload', notRestoredReasons: legacy });
    const result = getNotRestoredReasons();
    expect(result.tree?.blocked).toBe(true);
    expect(result.flattened.map((item) => item.category)).toEqual([
      'unload-handler',
      'cache-control-no-store',
    ]);
  });

  it('normalizes unknown values defensively', () => {
    expect(normalizeNotRestoredReasons(null)).toBeNull();
    expect(normalizeNotRestoredReasons('nope')).toBeNull();
    expect(
      normalizeNotRestoredReasons({
        reasons: [{ reason: 12 }, { nope: true }, 'rtc'],
        children: 'bad',
      })?.reasons,
    ).toEqual(['rtc']);
  });

  it('categorizes unknown reason strings by keyword', () => {
    expect(categorizeReason('custom-websocket-issue')).toBe('websocket');
    expect(categorizeReason('something-new')).toBe('other');
    expect(hintForReason('something-new')).toMatch(/back\/forward cache/i);
    expect(categorizeReason('broadcast-foo')).toBe('broadcastchannel');
    expect(categorizeReason('idb-blocked')).toBe('indexeddb');
    expect(categorizeReason('cache-control-private')).toBe('cache-control-no-store');
    expect(categorizeReason('webrtc-open')).toBe('webrtc');
    expect(categorizeReason('masked-frame')).toBe('masked');
    expect(categorizeReason('network-timeout')).toBe('network');
    expect(categorizeReason('unload-custom')).toBe('unload-handler');
  });
});
