import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { RegistrationMode } from '@sbm/shared';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

    const anonSession = await agent.get('/api/auth/session');
    expect(anonSession.status).toBe(200);
    expect(anonSession.body).toEqual({ authenticated: false, user: null });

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

    const authSession = await agent.get('/api/auth/session');
    expect(authSession.status).toBe(200);
    expect(authSession.body.authenticated).toBe(true);
    expect(authSession.body.user.username).toBe('alice');

    const csrf2 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const logoutRes = await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf2);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);

    const sessionAfterLogout = await agent.get('/api/auth/session');
    expect(sessionAfterLogout.status).toBe(200);
    expect(sessionAfterLogout.body).toEqual({ authenticated: false, user: null });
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
    const expRecord = allInvites.find((i) => i.id === expId);
    expect(expRecord).toBeDefined();
    if (!expRecord) return;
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

  it('supports admin user management: list with lastActiveAt, block/unblock, delete, and prune dormant users', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app, storage } = await createApp(config);

    // First user -> admin
    const admin = request.agent(app);
    const csrfA1 = (await admin.get('/api/auth/csrf')).body.csrfToken as string;
    const regA = await admin
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfA1)
      .send({ username: 'admin1', password: 'strong-password-123' });
    expect(regA.body.user.role).toBe('admin');
    const adminId = regA.body.user.id as string;
    const csrfA = (await admin.get('/api/auth/csrf')).body.csrfToken as string;

    // Second & third users -> regular users
    const bob = request.agent(app);
    const csrfB1 = (await bob.get('/api/auth/csrf')).body.csrfToken as string;
    const regB = await bob
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfB1)
      .send({ username: 'bob', password: 'strong-password-123' });
    const bobId = regB.body.user.id as string;

    const dormant = request.agent(app);
    const csrfD1 = (await dormant.get('/api/auth/csrf')).body.csrfToken as string;
    const regD = await dormant
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfD1)
      .send({ username: 'dormant_user', password: 'strong-password-123' });
    const dormantId = regD.body.user.id as string;

    // Non-admin cannot access admin user management endpoints
    expect((await bob.get('/api/auth/admin/users')).status).toBe(403);

    // Admin lists all users with lastActiveAt
    const listRes = await admin.get('/api/auth/admin/users');
    expect(listRes.status).toBe(200);
    expect(listRes.body.users).toHaveLength(3);
    expect(listRes.body.users[0].lastActiveAt).toBeTruthy();

    // Admin cannot block or delete self
    expect(
      (
        await admin
          .patch(`/api/auth/admin/users/${adminId}`)
          .set('X-CSRF-Token', csrfA)
          .send({ blocked: true })
      ).status,
    ).toBe(400);
    expect(
      (await admin.delete(`/api/auth/admin/users/${adminId}`).set('X-CSRF-Token', csrfA)).status,
    ).toBe(400);

    // Block Bob -> immediately invalidates Bob's session and prevents login
    const blockRes = await admin
      .patch(`/api/auth/admin/users/${bobId}`)
      .set('X-CSRF-Token', csrfA)
      .send({ blocked: true });
    expect(blockRes.status).toBe(200);
    expect(blockRes.body.user.blocked).toBe(true);
    expect((await bob.get('/api/auth/me')).status).toBe(401);

    const csrfB2 = (await bob.get('/api/auth/csrf')).body.csrfToken as string;
    const blockedLogin = await bob
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfB2)
      .send({ username: 'bob', password: 'strong-password-123' });
    expect(blockedLogin.status).toBe(403);

    // Unblock Bob -> login succeeds again
    const unblockRes = await admin
      .patch(`/api/auth/admin/users/${bobId}`)
      .set('X-CSRF-Token', csrfA)
      .send({ blocked: false });
    expect(unblockRes.status).toBe(200);
    const csrfB3 = (await bob.get('/api/auth/csrf')).body.csrfToken as string;
    expect(
      (
        await bob
          .post('/api/auth/login')
          .set('X-CSRF-Token', csrfB3)
          .send({ username: 'bob', password: 'strong-password-123' })
      ).status,
    ).toBe(200);

    // Backdate dormant_user's lastActiveAt by 120 days and prune inactive >= 90 days
    const storedUsers = await storage.readUsers();
    const targetDormant = storedUsers.find((u) => u.id === dormantId);
    expect(targetDormant).toBeDefined();
    if (!targetDormant) return;
    targetDormant.lastActiveAt = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
    await storage.writeUsers(storedUsers);

    const pruneRes = await admin
      .post('/api/auth/admin/users/prune')
      .set('X-CSRF-Token', csrfA)
      .send({ inactiveDays: 90 });
    expect(pruneRes.status).toBe(200);
    expect(pruneRes.body.removedCount).toBe(1);
    expect(pruneRes.body.removedUsernames).toEqual(['dormant_user']);

    // Delete Bob explicitly
    const delRes = await admin.delete(`/api/auth/admin/users/${bobId}`).set('X-CSRF-Token', csrfA);
    expect(delRes.status).toBe(200);
    const finalList = await admin.get('/api/auth/admin/users');
    expect(finalList.body.users).toHaveLength(1);
    expect(finalList.body.users[0].username).toBe('admin1');
  });
});
