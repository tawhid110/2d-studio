import { BRAND } from '../../shared';

const REMIX_HASH_PREFIX = '#remix=';
const MAX_REMIX_CHARS = 12000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function encodeRemixHash(source: string): string {
  const trimmed = source.trim().slice(0, MAX_REMIX_CHARS);
  const bytes = new TextEncoder().encode(trimmed);
  return `${REMIX_HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

export function decodeRemixHash(hash: string): string | null {
  if (!hash || !hash.startsWith(REMIX_HASH_PREFIX)) return null;
  const payload = hash.slice(REMIX_HASH_PREFIX.length).trim();
  if (!payload) return null;
  try {
    const bytes = base64UrlToBytes(payload);
    const decoded = new TextDecoder().decode(bytes);
    return decoded.trim().length > 0 ? decoded : null;
  } catch (err) {
    console.warn('[share:decodeRemixHash] Invalid remix hash:', err);
    return null;
  }
}

export function buildRemixShareUrl(source: string, baseHref?: string): string {
  const href = baseHref ?? (typeof window !== 'undefined' ? window.location.href : 'https://kineticcode.app/');
  const url = new URL(href);
  url.hash = encodeRemixHash(source);
  return url.toString();
}

export async function shareRemixUrl(
  source: string,
  title: string,
): Promise<{ ok: boolean; method: 'native' | 'clipboard' | 'none'; message: string }> {
  const shareUrl = buildRemixShareUrl(source);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${title} — ${BRAND.name} Remix`,
        text: `Watch and remix this ${BRAND.name} animation on your phone.`,
        url: shareUrl,
      });
      return { ok: true, method: 'native', message: 'Shared remix link.' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { ok: false, method: 'none', message: '' };
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      return { ok: true, method: 'clipboard', message: 'Remix link copied to clipboard.' };
    } catch (err) {
      console.warn('[share:shareRemixUrl] Clipboard copy failed:', err);
    }
  }

  return { ok: false, method: 'none', message: 'Could not copy link — copy from the address bar.' };
}
