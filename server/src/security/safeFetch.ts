import dns from 'node:dns/promises';
import net from 'node:net';
import { isSafeHttpUrl } from '@sbm/shared';

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfError';
  }
}

export function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (net.isIPv4(normalized)) {
    return isPrivateIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
    }
    if (
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertPublicHostname(hostname: string): Promise<void> {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower || lower === 'localhost' || lower.endsWith('.localhost') || lower.endsWith('.local')) {
    throw new SsrfError('Private or local hostnames are not allowed');
  }
  if (net.isIP(lower)) {
    if (isPrivateIp(lower)) {
      throw new SsrfError('Private IP addresses are not allowed');
    }
    return;
  }

  let records: { address: string }[];
  try {
    records = await dns.lookup(lower, { all: true });
  } catch {
    throw new SsrfError('Hostname could not be resolved');
  }

  if (records.length === 0 || records.some((r) => isPrivateIp(r.address))) {
    throw new SsrfError('Hostname resolves to a private IP address');
  }
}

export function detectImageContentType(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  // ICO: 00 00 01 00
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    return 'image/x-icon';
  }
  // GIF: 47 49 46 38
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function extractHtmlTitle(html: string): string | null {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!match) return null;
  const decoded = match[1]
    .replace(/\s+/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
  return decoded ? decoded.slice(0, 120) : null;
}

/**
 * Extracts the first safe http(s) favicon URL from HTML <link rel="...icon..."> tags.
 */
export function extractFaviconUrl(html: string, baseUrl: string): string | null {
  const linkRegex = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null) {
    const tag = match[0];
    const relMatch = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!relMatch) continue;
    const rel = relMatch[1].toLowerCase();
    if (!rel.includes('icon')) continue;
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!hrefMatch) continue;
    try {
      const resolved = new URL(hrefMatch[1].trim(), baseUrl).toString();
      if (isSafeHttpUrl(resolved)) {
        return resolved;
      }
    } catch {
      // ignore malformed href
    }
  }
  return null;
}

export async function safeFetchBytes(
  rawUrl: string,
  options: { maxBytes: number; timeoutMs?: number; maxRedirects?: number },
): Promise<{ buffer: Buffer; contentType: string }> {
  const timeoutMs = options.timeoutMs ?? 3000;
  const maxRedirects = options.maxRedirects ?? 2;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!isSafeHttpUrl(currentUrl)) {
      throw new SsrfError('Only http:// and https:// URLs are allowed');
    }
    const parsed = new URL(currentUrl);
    await assertPublicHostname(parsed.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'SBM-Bookmark-Manager/0.1' },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === maxRedirects) {
          throw new SsrfError('Too many redirects');
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (!res.ok || !res.body) {
        throw new Error(`Upstream returned HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > options.maxBytes) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
      return {
        buffer: Buffer.concat(chunks.map((c) => Buffer.from(c))),
        contentType: res.headers.get('content-type') ?? '',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new SsrfError('Redirect limit exceeded');
}
