import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import type { UserStorageService } from '../storage/userStorage.js';
import {
  SsrfError,
  assertPublicHostname,
  detectImageContentType,
  extractFaviconUrl,
  isPrivateIp,
  safeFetchBytes,
} from '../security/safeFetch.js';

export type FaviconFetchFn = typeof safeFetchBytes;
export type HostnameCheckFn = typeof assertPublicHostname;

export interface CachedFaviconHit {
  status: 'hit';
  buffer: Buffer;
  mime: string;
  etag: string;
  expiresAt: number;
}

export interface CachedFaviconMiss {
  status: 'miss';
  expiresAt: number;
}

export type CachedFaviconResult = CachedFaviconHit | CachedFaviconMiss;

interface DiskFaviconMeta {
  status: 'hit' | 'miss';
  mime?: string;
  etag?: string;
  fetchedAt: number;
  expiresAt: number;
}

const DEFAULT_HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const DEFAULT_MISS_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days (or until manual refresh)
const MAX_MEMORY_ENTRIES = 1000;
const DEFAULT_MAX_DISK_BYTES = 100 * 1024 * 1024; // 100 MB
const DEFAULT_MAX_DISK_HOSTS = 5000;

const MONOGRAM_PALETTE = [
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#dc2626',
  '#0891b2',
  '#db2777',
  '#475569',
];

/**
 * Generates a deterministic, safe SVG monogram icon for hosts without a favicon.
 * Strictly allows only a single uppercase ASCII alphanumeric or '?' character.
 */
export function buildMonogramSvg(domain: string, rawLabel?: string): { svg: Buffer; etag: string } {
  const source = rawLabel?.trim() || domain.replace(/^www\./i, '').trim();
  const candidate = Array.from(source)[0] ?? '?';
  const char = /[a-zA-Z0-9]/.test(candidate) ? candidate.toUpperCase() : '?';
  let hash = 0;
  for (let i = 0; i < domain.length; i += 1) {
    hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
  }
  const bg = MONOGRAM_PALETTE[hash % MONOGRAM_PALETTE.length];
  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><rect width="32" height="32" rx="6" fill="${bg}"/><text x="16" y="21" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="16" font-weight="700" fill="#ffffff">${char}</text></svg>`;
  const svg = Buffer.from(svgStr, 'utf-8');
  const etag = `"mono-${crypto.createHash('sha256').update(svg).digest('hex').slice(0, 16)}"`;
  return { svg, etag };
}

/**
 * Global, host-keyed favicon cache shared across all users:
 * 1. In-memory LRU map (sub-millisecond hits & negative-cache hits)
 * 2. Persistent disk cache under <DATA_DIR>/cache/favicons/
 * 3. In-flight deduplication so concurrent requests for the same host share one upstream fetch
 */
export class FaviconCacheService {
  private readonly memoryCache = new Map<string, CachedFaviconResult>();
  private readonly inFlight = new Map<string, Promise<CachedFaviconResult>>();
  private readonly hitTtlMs: number;
  private readonly missTtlMs: number;
  private readonly maxDiskBytes: number;
  private readonly maxDiskHosts: number;
  private readonly fetchBytes: FaviconFetchFn;
  private readonly checkHostname: HostnameCheckFn;
  private cacheVersion = Date.now();
  private writesSinceEvict = 0;

  constructor(
    private readonly storage: UserStorageService,
    options: {
      hitTtlMs?: number;
      missTtlMs?: number;
      maxDiskBytes?: number;
      maxDiskHosts?: number;
      fetchBytes?: FaviconFetchFn;
      checkHostname?: HostnameCheckFn;
    } = {},
  ) {
    this.hitTtlMs = options.hitTtlMs ?? DEFAULT_HIT_TTL_MS;
    this.missTtlMs = options.missTtlMs ?? DEFAULT_MISS_TTL_MS;
    this.maxDiskBytes = options.maxDiskBytes ?? DEFAULT_MAX_DISK_BYTES;
    this.maxDiskHosts = options.maxDiskHosts ?? DEFAULT_MAX_DISK_HOSTS;
    this.fetchBytes = options.fetchBytes ?? safeFetchBytes;
    this.checkHostname = options.checkHostname ?? assertPublicHostname;
  }

  private setMemory(domain: string, entry: CachedFaviconResult): void {
    if (this.memoryCache.has(domain)) {
      this.memoryCache.delete(domain);
    } else if (this.memoryCache.size >= MAX_MEMORY_ENTRIES) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.memoryCache.delete(oldestKey);
      }
    }
    this.memoryCache.set(domain, entry);
  }

  private cachePaths(domain: string): { binPath: string; metaPath: string } {
    const hash = crypto.createHash('sha256').update(domain).digest('hex');
    return {
      binPath: this.storage.resolveInsideRoot('cache', 'favicons', `${hash}.bin`),
      metaPath: this.storage.resolveInsideRoot('cache', 'favicons', `${hash}.meta.json`),
    };
  }

  private async readFromDisk(domain: string, now: number): Promise<CachedFaviconResult | null> {
    const { binPath, metaPath } = this.cachePaths(domain);
    try {
      const rawMeta = await fs.readFile(metaPath, 'utf-8');
      const meta = JSON.parse(rawMeta) as DiskFaviconMeta;
      if (!meta || typeof meta.expiresAt !== 'number' || meta.expiresAt <= now) {
        return null;
      }
      if (meta.status === 'miss') {
        return { status: 'miss', expiresAt: meta.expiresAt };
      }
      if (meta.status === 'hit' && meta.mime && meta.etag) {
        const buffer = await fs.readFile(binPath);
        return {
          status: 'hit',
          buffer,
          mime: meta.mime,
          etag: meta.etag,
          expiresAt: meta.expiresAt,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private async writeToDisk(domain: string, entry: CachedFaviconResult): Promise<void> {
    const { binPath, metaPath } = this.cachePaths(domain);
    await fs.mkdir(path.dirname(metaPath), { recursive: true });

    const meta: DiskFaviconMeta =
      entry.status === 'hit'
        ? {
            status: 'hit',
            mime: entry.mime,
            etag: entry.etag,
            fetchedAt: Date.now(),
            expiresAt: entry.expiresAt,
          }
        : {
            status: 'miss',
            fetchedAt: Date.now(),
            expiresAt: entry.expiresAt,
          };

    if (entry.status === 'hit') {
      const tmpBin = `${binPath}.tmp.${crypto.randomBytes(6).toString('hex')}`;
      await fs.writeFile(tmpBin, entry.buffer, { mode: 0o600 });
      await fs.rename(tmpBin, binPath);
    }
    await this.storage.writeJsonAtomic(metaPath, meta);

    this.writesSinceEvict += 1;
    if (this.writesSinceEvict >= 10) {
      this.writesSinceEvict = 0;
      await this.evictDiskCacheIfNeeded().catch(() => {});
    }
  }

  /**
   * Enforces disk size (maxDiskBytes) and host count (maxDiskHosts) caps on the global
   * favicon cache by evicting the oldest entries first (LRU by fetchedAt).
   */
  async evictDiskCacheIfNeeded(): Promise<number> {
    const dir = this.storage.resolveInsideRoot('cache', 'favicons');
    let files: string[];
    try {
      files = await fs.readdir(dir);
    } catch {
      return 0;
    }

    const metaFiles = files.filter((f) => f.endsWith('.meta.json'));
    const entries: { hash: string; fetchedAt: number; bytes: number }[] = [];
    let totalBytes = 0;

    for (const mf of metaFiles) {
      const hash = mf.slice(0, -'.meta.json'.length);
      const metaPath = this.storage.resolveInsideRoot('cache', 'favicons', mf);
      const binPath = this.storage.resolveInsideRoot('cache', 'favicons', `${hash}.bin`);
      const [metaStat, binStat] = await Promise.all([
        fs.stat(metaPath).catch(() => null),
        fs.stat(binPath).catch(() => null),
      ]);
      const bytes = (metaStat?.size ?? 0) + (binStat?.size ?? 0);
      let fetchedAt = metaStat?.mtimeMs ?? 0;
      try {
        const parsed = JSON.parse(await fs.readFile(metaPath, 'utf-8')) as Partial<DiskFaviconMeta>;
        if (typeof parsed.fetchedAt === 'number') fetchedAt = parsed.fetchedAt;
      } catch {
        // Use mtime fallback
      }
      totalBytes += bytes;
      entries.push({ hash, fetchedAt, bytes });
    }

    if (entries.length <= this.maxDiskHosts && totalBytes <= this.maxDiskBytes) {
      return 0;
    }

    entries.sort((a, b) => a.fetchedAt - b.fetchedAt);
    let evicted = 0;
    let remainingHosts = entries.length;
    for (const item of entries) {
      if (remainingHosts <= this.maxDiskHosts && totalBytes <= this.maxDiskBytes) break;
      const metaPath = this.storage.resolveInsideRoot(
        'cache',
        'favicons',
        `${item.hash}.meta.json`,
      );
      const binPath = this.storage.resolveInsideRoot('cache', 'favicons', `${item.hash}.bin`);
      await Promise.all([fs.unlink(metaPath).catch(() => {}), fs.unlink(binPath).catch(() => {})]);
      totalBytes -= item.bytes;
      remainingHosts -= 1;
      evicted += 1;
    }
    return evicted;
  }

  private async fetchUpstreamFavicon(
    domain: string,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    // 1. Try standard /favicon.ico first
    try {
      const { buffer } = await this.fetchBytes(`https://${domain}/favicon.ico`, {
        maxBytes: 64 * 1024,
        timeoutMs: 3000,
      });
      const mime = detectImageContentType(buffer);
      if (mime) {
        return { buffer, mime };
      }
    } catch (err) {
      if (err instanceof SsrfError) throw err;
    }

    // 2. Fallback: inspect homepage HTML <link rel="...icon...">
    try {
      const baseUrl = `https://${domain}/`;
      const { buffer: htmlBuf } = await this.fetchBytes(baseUrl, {
        maxBytes: 64 * 1024,
        timeoutMs: 3000,
      });
      const iconUrl = extractFaviconUrl(htmlBuf.toString('utf-8'), baseUrl);
      if (iconUrl) {
        const { buffer } = await this.fetchBytes(iconUrl, {
          maxBytes: 64 * 1024,
          timeoutMs: 3000,
        });
        const mime = detectImageContentType(buffer);
        if (mime) {
          return { buffer, mime };
        }
      }
    } catch (err) {
      if (err instanceof SsrfError) throw err;
    }

    return null;
  }

  getCacheVersion(): number {
    return this.cacheVersion;
  }

  /**
   * Clears both in-memory and persistent global disk favicon caches on demand.
   */
  async clearCache(): Promise<{ cleared: number; cacheVersion: number }> {
    const memCount = this.memoryCache.size;
    this.memoryCache.clear();
    this.inFlight.clear();

    const dir = this.storage.resolveInsideRoot('cache', 'favicons');
    let diskRemoved = 0;
    try {
      const files = await fs.readdir(dir);
      await Promise.all(
        files.map(async (file) => {
          const target = this.storage.resolveInsideRoot('cache', 'favicons', path.basename(file));
          await fs.unlink(target).catch(() => {});
          diskRemoved += 1;
        }),
      );
    } catch {
      // Directory may not exist yet
    }

    this.cacheVersion = Date.now();
    return {
      cleared: Math.max(memCount, Math.ceil(diskRemoved / 2)),
      cacheVersion: this.cacheVersion,
    };
  }

  async getFavicon(rawDomain: string): Promise<CachedFaviconResult> {
    const domain = rawDomain.trim().toLowerCase();
    const now = Date.now();

    // 1. Immediately reject explicit local/private literal hosts (SSRF guard -> 400)
    const bare = domain.replace(/^\[|\]$/g, '');
    if (
      !bare ||
      bare === 'localhost' ||
      bare.endsWith('.localhost') ||
      bare.endsWith('.local') ||
      (net.isIP(bare) && isPrivateIp(bare))
    ) {
      throw new SsrfError('Private or local hostnames are not allowed');
    }

    // 2. Check in-memory global LRU cache (instant, skips DNS)
    const mem = this.memoryCache.get(domain);
    if (mem && mem.expiresAt > now) {
      this.setMemory(domain, mem);
      return mem;
    }

    // 3. Check persistent global disk cache (skips DNS & network)
    const disk = await this.readFromDisk(domain, now);
    if (disk) {
      this.setMemory(domain, disk);
      return disk;
    }

    // 4. Deduplicate concurrent upstream fetches for the same host
    const pending = this.inFlight.get(domain);
    if (pending) {
      return pending;
    }

    const fetchPromise = (async (): Promise<CachedFaviconResult> => {
      let fetched: { buffer: Buffer; mime: string } | null = null;
      try {
        // Validate DNS resolves strictly to public IPs before any outbound fetch.
        // If a corporate/VPN/intranet domain is unresolvable or resolves to a private IP,
        // never fetch it — cache a 'miss' so the client gets a clean 200 monogram SVG
        // without spamming 400 errors or repeating DNS lookups.
        await this.checkHostname(domain);
        fetched = await this.fetchUpstreamFavicon(domain);
      } catch (err) {
        if (!(err instanceof SsrfError)) {
          throw err;
        }
        fetched = null;
      }

      const result: CachedFaviconResult = fetched
        ? {
            status: 'hit',
            buffer: fetched.buffer,
            mime: fetched.mime,
            etag: `"${crypto.createHash('sha256').update(fetched.buffer).digest('hex').slice(0, 20)}"`,
            expiresAt: Date.now() + this.hitTtlMs,
          }
        : {
            status: 'miss',
            expiresAt: Date.now() + this.missTtlMs,
          };

      this.setMemory(domain, result);
      await this.writeToDisk(domain, result).catch(() => {
        // Non-fatal if cache write fails
      });
      return result;
    })();

    this.inFlight.set(domain, fetchPromise);
    try {
      return await fetchPromise;
    } finally {
      this.inFlight.delete(domain);
    }
  }
}
