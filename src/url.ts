export function redactUrl(url: string | null, includeUrls: boolean): string | null {
  if (url == null) {
    return null;
  }
  if (includeUrls) {
    return url;
  }
  try {
    const parsed = new URL(url, 'https://bfcachekit.invalid');
    if (parsed.origin === 'https://bfcachekit.invalid') {
      return parsed.pathname;
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    const withoutHash = url.split('#')[0] ?? url;
    return withoutHash.split('?')[0] ?? withoutHash;
  }
}
