import { describe, expect, it } from 'vitest';
import { redactUrl } from '../src/url.js';

describe('redactUrl', () => {
  it('strips query and hash by default', () => {
    expect(redactUrl('https://example.com/a/b?x=1#y', false)).toBe('https://example.com/a/b');
    expect(redactUrl('/relative?x=1#y', false)).toBe('/relative');
    expect(redactUrl(null, false)).toBeNull();
  });

  it('returns the original URL when includeUrls is true', () => {
    expect(redactUrl('https://example.com/a?x=1', true)).toBe('https://example.com/a?x=1');
  });
});
