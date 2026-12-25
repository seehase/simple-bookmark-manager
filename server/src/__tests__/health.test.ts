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
    expect(notFoundRes.status).toBe(404);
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
