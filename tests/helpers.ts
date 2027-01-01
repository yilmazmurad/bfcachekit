export function dispatchPageTransition(
  type: 'pageshow' | 'pagehide',
  persisted: boolean,
): PageTransitionEvent {
  const event = new PageTransitionEvent(type, { persisted });
  window.dispatchEvent(event);
  return event;
}

export function mockNavigationEntry(entry: { type?: string; notRestoredReasons?: unknown }): void {
  Object.defineProperty(performance, 'getEntriesByType', {
    configurable: true,
    writable: true,
    value: (kind: string) => {
      if (kind === 'navigation') {
        return [entry];
      }
      return [];
    },
  });
}
