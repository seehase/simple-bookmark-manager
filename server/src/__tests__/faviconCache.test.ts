import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserStorageService } from '../storage/userStorage.js';
import { FaviconCacheService, buildMonogramSvg } from '../services/faviconCache.js';
import { SsrfError, extractFaviconUrl } from '../security/safeFetch.js';

const SAMPLE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('FaviconCacheService (Global Host-Keyed Cache)', () => {
  let tmpDir: string;
  let storage: UserStorageService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-favicon-test-'));
    storage = new UserStorageService(tmpDir);
    await storage.init();
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('extracts favicon URL from HTML link tags', () => {
    const html = `<html><head><link rel="shortcut icon" href="/assets/icon.png"></head></html>`;
    expect(extractFaviconUrl(html, 'https://example.com/')).toBe(
      'https://example.com/assets/icon.png',
    );
    expect(extractFaviconUrl('<html><head></head></html>', 'https://example.com/')).toBeNull();
  });

  it('caches hits in memory and on disk globally across service restarts, and deduplicates concurrent fetches', async () => {
    const fetchBytes = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { buffer: SAMPLE_PNG, contentType: 'image/png' };
    });
    const checkHostname = vi.fn(async () => {});

    const cache1 = new FaviconCacheService(storage, { fetchBytes, checkHostname });

    // Concurrent requests for same host share ONE upstream fetch
    const [r1, r2, r3] = await Promise.all([
      cache1.getFavicon('example.com'),
      cache1.getFavicon('EXAMPLE.COM'),
      cache1.getFavicon('example.com'),
    ]);

    expect(fetchBytes).toHaveBeenCalledTimes(1);
    expect(r1.status).toBe('hit');
    expect(r2.status).toBe('hit');
    expect(r3.status).toBe('hit');

    // Second instance with empty memory cache loads from shared disk cache (0 new upstream fetches)
    const cache2 = new FaviconCacheService(storage, { fetchBytes, checkHostname });
    const fromDisk = await cache2.getFavicon('example.com');
    expect(fromDisk.status).toBe('hit');
    if (fromDisk.status === 'hit') {
      expect(fromDisk.mime).toBe('image/png');
      expect(fromDisk.buffer.equals(SAMPLE_PNG)).toBe(true);
    }
    expect(fetchBytes).toHaveBeenCalledTimes(1);
  });

  it('falls back to HTML <link rel="icon"> when /favicon.ico fails, and caches misses globally', async () => {
    const fetchBytes = vi.fn(async (url: string) => {
      if (url === 'https://modern.example/favicon.ico') {
        throw new Error('404');
      }
      if (url === 'https://modern.example/') {
        return {
          buffer: Buffer.from('<head><link rel="icon" href="/img/logo.png"></head>'),
          contentType: 'text/html',
        };
      }
      if (url === 'https://modern.example/img/logo.png') {
        return { buffer: SAMPLE_PNG, contentType: 'image/png' };
      }
      throw new Error('not found');
    });
    const checkHostname = vi.fn(async () => {});

    const cache = new FaviconCacheService(storage, { fetchBytes, checkHostname });
    const res = await cache.getFavicon('modern.example');
    expect(res.status).toBe('hit');
    if (res.status === 'hit') {
      expect(res.mime).toBe('image/png');
    }

    // Domain with no icon caches a global miss on disk so subsequent lookups make 0 network calls
    const miss1 = await cache.getFavicon('noicon.example');
    expect(miss1.status).toBe('miss');
    const callsAfterMiss1 = fetchBytes.mock.calls.length;

    const cacheRestarted = new FaviconCacheService(storage, { fetchBytes, checkHostname });
    const miss2 = await cacheRestarted.getFavicon('noicon.example');
    expect(miss2.status).toBe('miss');
    expect(fetchBytes.mock.calls.length).toBe(callsAfterMiss1);

    // Monogram SVG helper produces safe single-char SVG
    const { svg, etag } = buildMonogramSvg('noicon.example', '<script>x');
    expect(svg.toString('utf-8')).toContain('>?</text>');
    expect(etag).toMatch(/^"mono-/);

    const { svg: svgA } = buildMonogramSvg('noicon.example', 'Alpha');
    expect(svgA.toString('utf-8')).toContain('>A</text>');

    // clearCache wipes memory and disk cache so subsequent lookups refetch
    const cleared = await cacheRestarted.clearCache();
    expect(cleared.cleared).toBeGreaterThanOrEqual(1);
    expect(cleared.cacheVersion).toBeGreaterThan(0);
    await cacheRestarted.getFavicon('noicon.example');
    expect(fetchBytes.mock.calls.length).toBeGreaterThan(callsAfterMiss1);
  });

  it('caches a miss without fetching when a domain fails DNS or resolves to a private IP, while still rejecting literal private hosts', async () => {
    const fetchBytes = vi.fn(async () => ({ buffer: SAMPLE_PNG, contentType: 'image/png' }));
    const checkHostname = vi.fn(async () => {
      throw new SsrfError('Hostname resolves to a private IP address');
    });

    const cache = new FaviconCacheService(storage, { fetchBytes, checkHostname });

    // Literal private/local hosts are still immediately rejected with SsrfError (400)
    await expect(cache.getFavicon('127.0.0.1')).rejects.toThrow(SsrfError);
    await expect(cache.getFavicon('localhost')).rejects.toThrow(SsrfError);

    // Intranet/VPN domain returns cached miss without making any outbound fetch
    const r1 = await cache.getFavicon('jira.internal.corp');
    expect(r1.status).toBe('miss');
    expect(fetchBytes).not.toHaveBeenCalled();
    expect(checkHostname).toHaveBeenCalledTimes(1);

    // Second lookup hits cache without even re-running DNS
    const r2 = await cache.getFavicon('jira.internal.corp');
    expect(r2.status).toBe('miss');
    expect(checkHostname).toHaveBeenCalledTimes(1);
  });
});
