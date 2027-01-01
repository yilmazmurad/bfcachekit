import { describe, expect, it } from 'vitest';
import { getNavigationEntry, readPerformanceNavigationType } from '../src/navigation.js';

describe('navigation helpers', () => {
  it('returns undefined when getEntriesByType throws', () => {
    const original = performance.getEntriesByType;
    performance.getEntriesByType = () => {
      throw new Error('blocked');
    };
    expect(getNavigationEntry()).toBeUndefined();
    expect(readPerformanceNavigationType()).toBe('navigate');
    performance.getEntriesByType = original;
  });
});
