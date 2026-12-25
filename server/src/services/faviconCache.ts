import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { UserStorageService } from '../storage/userStorage.js';
import {
  SsrfError,
  assertPublicHostname,
  detectImageContentType,
  extractFaviconUrl,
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
const DEFAULT_MISS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_MEMORY_ENTRIES = 1000;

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
  private readonly fetchBytes: FaviconFetchFn;
  private readonly checkHostname: HostnameCheckFn;

  constructor(
    private readonly storage: UserStorageService,
    options: {
      hitTtlMs?: number;
      missTtlMs?: number;
      fetchBytes?: FaviconFetchFn;
      checkHostname?: HostnameCheckFn;
    } = {},
  ) {
    this.hitTtlMs = options.hitTtlMs ?? DEFAULT_HIT_TTL_MS;
    this.missTtlMs = options.missTtlMs ?? DEFAULT_MISS_TTL_MS;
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

  async getFavicon(rawDomain: string): Promise<CachedFaviconResult> {
    const domain = rawDomain.trim().toLowerCase();
    const now = Date.now();

    // 1. Check in-memory global LRU cache
    const mem = this.memoryCache.get(domain);
    if (mem && mem.expiresAt > now) {
      this.setMemory(domain, mem);
      return mem;
    }

    // 2. Validate hostname is public (SSRF guard) before disk/network lookup
    await this.checkHostname(domain);

    // 3. Check persistent global disk cache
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
      const fetched = await this.fetchUpstreamFavicon(domain);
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
