import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNavigationType, onPageHide, onRestore, wasRestored } from '../src/index.js';
import { dispatchPageTransition, mockNavigationEntry } from './helpers.js';

describe('lifecycle helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls onRestore only for persisted pageshow events', () => {
    const callback = vi.fn();
    const unsubscribe = onRestore(callback);

    dispatchPageTransition('pageshow', false);
    expect(callback).not.toHaveBeenCalled();
    expect(wasRestored()).toBe(false);

    dispatchPageTransition('pageshow', true);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(wasRestored()).toBe(true);
    expect(getNavigationType()).toBe('restore');

    unsubscribe();
    dispatchPageTransition('pageshow', true);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('calls onPageHide only for persisted pagehide events', () => {
    const callback = vi.fn();
    const unsubscribe = onPageHide(callback);

    dispatchPageTransition('pagehide', false);
    expect(callback).not.toHaveBeenCalled();

    dispatchPageTransition('pagehide', true);
    expect(callback).toHaveBeenCalledTimes(1);

    unsubscribe();
    dispatchPageTransition('pagehide', true);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('reads navigate, reload, back_forward, and prerender from the navigation entry', () => {
    mockNavigationEntry({ type: 'navigate' });
    expect(getNavigationType()).toBe('navigate');

    mockNavigationEntry({ type: 'reload' });
    expect(getNavigationType()).toBe('reload');

    mockNavigationEntry({ type: 'back_forward' });
    expect(getNavigationType()).toBe('back_forward');

    mockNavigationEntry({ type: 'prerender' });
    expect(getNavigationType()).toBe('prerender');
  });

  it('falls back to the legacy performance.navigation type', () => {
    mockNavigationEntry({});
    Object.defineProperty(performance, 'navigation', {
      configurable: true,
      value: { type: 1 },
    });
    expect(getNavigationType()).toBe('reload');

    Object.defineProperty(performance, 'navigation', {
      configurable: true,
      value: { type: 2 },
    });
    expect(getNavigationType()).toBe('back_forward');
  });

  it('reports prerender when the document is prerendering', () => {
    mockNavigationEntry({ type: 'navigate' });
    Object.defineProperty(document, 'prerendering', {
      configurable: true,
      value: true,
    });
    expect(getNavigationType()).toBe('prerender');
    Object.defineProperty(document, 'prerendering', {
      configurable: true,
      value: false,
    });
  });
});
