import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { redactObject } from '../logger.js';

describe('Core Express App & Health Endpoint', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-app-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('serves /api/health with version and strict security headers', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3333,
      dataDir: tmpDir,
      version: '0.1.0',
    });
    const { app } = await createApp(config);

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', version: '0.1.0' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain('unsafe-inline');
    expect(res.headers['permissions-policy']).toContain('camera=()');
  });

  it('rejects disallowed HTTP methods and unknown API routes', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
    });
    const { app } = await createApp(config);

    const putRes = await request(app).put('/api/health');
    expect(putRes.status).toBe(405);

    const notFoundRes = await request(app).get('/api/does-not-exist');
    expect(notFoundRes.status).toBe(401);

    const wellKnownRes = await request(app).get('/.well-known/ard.json');
    expect(wellKnownRes.status).toBe(404);
  });

  it('serves dynamic robots.txt, sitemap.xml, and injects SEO metadata based on PUBLIC_URL', async () => {
    const fakeDistDir = path.join(tmpDir, 'dist');
    await fs.mkdir(path.join(fakeDistDir, 'assets'), { recursive: true });
    await fs.writeFile(
      path.join(fakeDistDir, 'index.html'),
      '<!doctype html><html><head><title>SBM</title></head><body><div id="root"></div></body></html>',
      'utf-8',
    );
    await fs.writeFile(path.join(fakeDistDir, 'assets', 'app-123.js'), 'console.log(1);', 'utf-8');

    // 1. Public instance with PUBLIC_URL configured
    const publicConfig = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      clientDistDir: fakeDistDir,
      publicUrl: 'https://example.org/',
      allowSearchIndexing: true,
    });
    const { app: publicApp } = await createApp(publicConfig);

    const robotsRes = await request(publicApp).get('/robots.txt');
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.headers['content-type']).toContain('text/plain');
    expect(robotsRes.text).toContain('Allow: /');
    expect(robotsRes.text).toContain('Disallow: /api/');
    expect(robotsRes.text).toContain('Sitemap: https://example.org/sitemap.xml');

    const sitemapRes = await request(publicApp).get('/sitemap.xml');
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers['content-type']).toContain('application/xml');
    expect(sitemapRes.text).toContain('<loc>https://example.org/</loc>');

    const llmsRes = await request(publicApp).get('/llms.txt');
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.headers['content-type']).toContain('text/markdown');
    expect(llmsRes.text).toContain('# SBM — Simple Bookmark Manager');
    expect(llmsRes.text).toContain('https://example.org/');

    const htmlRes = await request(publicApp).get('/');
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['cache-control']).toBe('no-cache');
    expect(htmlRes.text).toContain('<link rel="canonical" href="https://example.org/" />');
    expect(htmlRes.text).toContain('<meta property="og:url" content="https://example.org/" />');
    expect(htmlRes.text).toContain('application/ld+json');
    expect(htmlRes.text).not.toContain('noindex');

    const assetRes = await request(publicApp).get('/assets/app-123.js');
    expect(assetRes.status).toBe(200);
    expect(assetRes.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    // 2. Private instance (indexing disabled)
    const privateConfig = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      clientDistDir: fakeDistDir,
      publicUrl: '',
      allowSearchIndexing: false,
    });
    const { app: privateApp } = await createApp(privateConfig);

    const privRobots = await request(privateApp).get('/robots.txt');
    expect(privRobots.status).toBe(200);
    expect(privRobots.text).toContain('Disallow: /');

    const privSitemap = await request(privateApp).get('/sitemap.xml');
    expect(privSitemap.status).toBe(404);

    const privLlms = await request(privateApp).get('/llms.txt');
    expect(privLlms.status).toBe(404);

    const privHtml = await request(privateApp).get('/');
    expect(privHtml.status).toBe(200);
    expect(privHtml.text).toContain('<meta name="robots" content="noindex, nofollow" />');
  });

  it('redacts sensitive fields in logger helper', () => {
    const redacted = redactObject({
      username: 'alice',
      password: 'super-secret-password',
      nested: { token: 'abc', csrfToken: 'xyz', ok: true },
    });
    expect(redacted).toEqual({
      username: 'alice',
      password: '[REDACTED]',
      nested: { token: '[REDACTED]', csrfToken: '[REDACTED]', ok: true },
    });
  });
});
