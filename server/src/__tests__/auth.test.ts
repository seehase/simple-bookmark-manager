import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RegistrationMode } from '@sbm/shared';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';

describe('Authentication, Sessions & Invite Mode API', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-auth-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function setupApp(registrationMode: RegistrationMode = 'open', inviteExpiryDays = 7) {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode,
      inviteExpiryDays,
    });
    return createApp(config);
  }

  it('rejects mutations without a valid CSRF token', async () => {
    const { app } = await setupApp('open');
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'alice', password: 'strong-password-123' });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/CSRF/i);
  });

  it('registers first user as admin in open mode, sets HttpOnly cookie, accesses /me, and logs out', async () => {
    const { app } = await setupApp('open');
    const agent = request.agent(app);

    const cfgRes = await agent.get('/api/auth/config');
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.registrationMode).toBe('open');
    expect(cfgRes.body.needsBootstrap).toBe(true);

    const csrfToken = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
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

    const csrf2 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const logoutRes = await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf2);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('rejects duplicate usernames, weak passwords, and invalid credentials', async () => {
    const { app } = await setupApp('open');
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

  it('enforces invite mode with one-time bootstrap invite, single-use invites, expiry, and revocation', async () => {
    const { app, storage } = await setupApp('invite', 7);
    const agent = request.agent(app);
    const csrf1 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;

    // Empty instance reports invite mode + needsBootstrap=true
    const cfg1 = await agent.get('/api/auth/config');
    expect(cfg1.body.registrationMode).toBe('invite');
    expect(cfg1.body.needsBootstrap).toBe(true);
    expect(cfg1.body.bootstrapInviteIssued).toBe(false);

    // Registration without invite code is rejected
    const noCode = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf1)
      .send({ username: 'owner', password: 'owner-password-123' });
    expect(noCode.status).toBe(403);

    // Generate ONE initial bootstrap invite on empty /data
    const boot1 = await agent.post('/api/auth/bootstrap-invite').set('X-CSRF-Token', csrf1);
    expect(boot1.status).toBe(201);
    const bootCode = boot1.body.inviteCode as string;
    expect(bootCode.length).toBeGreaterThanOrEqual(20);

    // Second bootstrap invite call is rejected
    const boot2 = await agent.post('/api/auth/bootstrap-invite').set('X-CSRF-Token', csrf1);
    expect(boot2.status).toBe(403);

    // Invalid invite code is rejected
    const badCode = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf1)
      .send({ username: 'owner', password: 'owner-password-123', inviteCode: 'wrong-code' });
    expect(badCode.status).toBe(403);

    // Register first admin with bootstrap invite code
    const regOwner = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf1)
      .send({ username: 'owner', password: 'owner-password-123', inviteCode: bootCode });
    expect(regOwner.status).toBe(201);
    expect(regOwner.body.user.role).toBe('admin');

    // Reusing the same bootstrap invite code is rejected
    const csrf2 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const replay = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf2)
      .send({ username: 'second', password: 'second-password-123', inviteCode: bootCode });
    expect(replay.status).toBe(403);

    // Bootstrap endpoint is permanently closed once a user exists
    const bootAfter = await agent.post('/api/auth/bootstrap-invite').set('X-CSRF-Token', csrf2);
    expect(bootAfter.status).toBe(403);

    // Registered user creates a new invite code
    const createInv = await agent.post('/api/auth/invites').set('X-CSRF-Token', csrf2);
    expect(createInv.status).toBe(201);
    const userInviteCode = createInv.body.inviteCode as string;
    const userInviteId = createInv.body.invite.id as string;

    // List invites shows both bootstrap (used) and new (active)
    const listInv = await agent.get('/api/auth/invites');
    expect(listInv.status).toBe(200);
    expect(listInv.body.invites).toHaveLength(2);

    // Second user registers with the new invite code
    const agent2 = request.agent(app);
    const csrfUser2 = (await agent2.get('/api/auth/csrf')).body.csrfToken as string;
    const regUser2 = await agent2
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfUser2)
      .send({ username: 'guest', password: 'guest-password-123', inviteCode: userInviteCode });
    expect(regUser2.status).toBe(201);
    expect(regUser2.body.user.role).toBe('user');

    // Expired invite code is rejected
    const expInv = await agent.post('/api/auth/invites').set('X-CSRF-Token', csrf2);
    const expCode = expInv.body.inviteCode as string;
    const expId = expInv.body.invite.id as string;
    const allInvites = await storage.readInvites();
    const expRecord = allInvites.find((i) => i.id === expId)!;
    expRecord.expiresAt = Date.now() - 1000;
    await storage.writeInvites(allInvites);

    const csrfUser2Next = (await agent2.get('/api/auth/csrf')).body.csrfToken as string;
    const regExpired = await agent2
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfUser2Next)
      .send({ username: 'lateuser', password: 'late-password-123', inviteCode: expCode });
    expect(regExpired.status).toBe(403);
    expect(regExpired.body.error).toMatch(/expired/i);

    // Revoke invite
    const revokeRes = await agent
      .delete(`/api/auth/invites/${userInviteId}`)
      .set('X-CSRF-Token', csrf2);
    expect(revokeRes.status).toBe(200);

    const badRevoke = await agent.delete('/api/auth/invites/bad-id').set('X-CSRF-Token', csrf2);
    expect(badRevoke.status).toBe(400);

    const missingRevoke = await agent
      .delete('/api/auth/invites/00000000-0000-4000-8000-000000000000')
      .set('X-CSRF-Token', csrf2);
    expect(missingRevoke.status).toBe(404);

    // Non-admin user only sees their own invites and cannot revoke admin's invite
    const guestList = await agent2.get('/api/auth/invites');
    expect(guestList.status).toBe(200);
    expect(guestList.body.invites).toHaveLength(0);
    const guestRevokeOther = await agent2
      .delete(`/api/auth/invites/${expId}`)
      .set('X-CSRF-Token', csrfUser2Next);
    expect(guestRevokeOther.status).toBe(404);
  });
});
