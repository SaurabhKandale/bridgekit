const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_UNQUOTED_SHELL_ARG = /^[a-zA-Z0-9._/:@=+-]+$/;

export function isSafeKey(key: string): boolean {
  return key.length > 0 && !DANGEROUS_KEYS.has(key);
}

export function sanitizeIdentifier(raw: string, fallback = 'tool'): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.length > 0 && isSafeKey(cleaned) ? cleaned : fallback;
}

export function shellQuote(raw: string): string {
  const cleaned = raw.replace(/[\r\n\0]+/g, ' ').trim();
  if (!cleaned) return "''";
  if (SAFE_UNQUOTED_SHELL_ARG.test(cleaned)) {
    return cleaned;
  }
  return `'${cleaned.replace(/'/g, "'\\''")}'`;
}

export function safeHttpUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function safeCursorDeeplink(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function isRawGithubUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && parsed.hostname === 'raw.githubusercontent.com';
  } catch {
    return false;
  }
}
