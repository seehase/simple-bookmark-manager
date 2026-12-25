import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';

describe('Authentication & Session API', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-auth-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function setupApp(allowRegistration: 'true' | 'false' | 'first-only' = 'true') {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      allowRegistration,
    });
    const { app } = await createApp(config);
    return app;
  }

  it('rejects mutations without a valid CSRF token', async () => {
    const app = await setupApp();
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'alice', password: 'strong-password-123' });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/CSRF/i);
  });

  it('registers first user as admin, sets HttpOnly cookie, accesses /me, logs out, and invalidates sessions', async () => {
    const app = await setupApp();
    const agent = request.agent(app);

    const csrfRes = await agent.get('/api/auth/csrf');
    expect(csrfRes.status).toBe(200);
    const csrfToken = csrfRes.body.csrfToken as string;
    expect(csrfToken.length).toBeGreaterThanOrEqual(32);

    const regRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({ username: 'alice', password: 'strong-password-123' });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.username).toBe('alice');
    expect(regRes.body.user.role).toBe('admin');

    const setCookies = regRes.headers['set-cookie'] as unknown as string[];
    const sidCookie = setCookies.find((c) => c.startsWith('sbm_sid='));
    expect(sidCookie).toContain('HttpOnly');
    expect(sidCookie).toContain('SameSite=Lax');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.username).toBe('alice');

    // Refresh CSRF after register rotated it
    const csrf2 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const logoutRes = await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf2);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('rejects duplicate usernames, weak passwords, and invalid credentials', async () => {
    const app = await setupApp();
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/auth/csrf')).body.csrfToken as string;

    const weakRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ username: 'bob', password: '123' });
    expect(weakRes.status).toBe(400);

    const okRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ username: 'bob', password: 'valid-password-123' });
    expect(okRes.status).toBe(201);

    const csrf2 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const dupRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf2)
      .send({ username: 'BOB', password: 'another-password-123' });
    expect(dupRes.status).toBe(409);

    const badPassRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({ username: 'bob', password: 'wrong-password' });
    expect(badPassRes.status).toBe(401);

    const unknownRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({ username: 'nobody', password: 'wrong-password' });
    expect(unknownRes.status).toBe(401);

    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf2)
      .send({ username: 'bob', password: 'valid-password-123' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.username).toBe('bob');
  });

  it('enforces ALLOW_REGISTRATION=first-only and false', async () => {
    const appFirstOnly = await setupApp('first-only');
    const agent = request.agent(appFirstOnly);
    const csrf1 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;

    const first = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf1)
      .send({ username: 'owner', password: 'owner-password-123' });
    expect(first.status).toBe(201);

    const csrf2 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const second = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf2)
      .send({ username: 'intruder', password: 'intruder-password-123' });
    expect(second.status).toBe(403);

    const appDisabled = await setupApp('false');
    const agent2 = request.agent(appDisabled);
    const csrf3 = (await agent2.get('/api/auth/csrf')).body.csrfToken as string;
    const blocked = await agent2
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf3)
      .send({ username: 'anyone', password: 'anyone-password-123' });
    expect(blocked.status).toBe(403);
  });
});
