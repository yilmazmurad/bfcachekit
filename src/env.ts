export function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.addEventListener === 'function';
}

export function getDocument(): Document | undefined {
  return typeof document !== 'undefined' ? document : undefined;
}
