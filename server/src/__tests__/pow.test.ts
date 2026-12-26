import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PowChallengeResponse, PowSolution } from '@sbm/shared';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { PowService } from '../security/pow.js';
import { FaviconCacheService } from '../services/faviconCache.js';
import { UserStorageService } from '../storage/userStorage.js';

function solveInNode(challenge: PowChallengeResponse): PowSolution {
  const prefix = '0'.repeat(challenge.difficulty);
  for (let nonce = 0; nonce < 5_000_000; nonce += 1) {
    const hash = crypto
      .createHash('sha256')
      .update(`${challenge.challenge}:${challenge.salt}:${nonce}`)
      .digest('hex');
    if (hash.startsWith(prefix)) {
      return { ...challenge, nonce };
    }
  }
  throw new Error('Failed to solve PoW');
}

describe('Public Hardening: PoW, Honeypot, Quotas & Cache Eviction', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-hardening-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('validates PowService solutions, blocks replays, tampered signatures, expired and fast submissions', () => {
    const pow = new PowService('test-secret-0123456789abcdef0123456789abcdef');
    const now = Date.now();
    const ch = pow.createChallenge(2, now);
    const sol = solveInNode(ch);

    // Too fast (< 1500ms)
    expect(pow.verifySolution(sol, 2, { now: now + 200, minFillMs: 1500 }).ok).toBe(false);
    // Tampered signature
    expect(
      pow.verifySolution({ ...sol, signature: '0'.repeat(64) }, 2, { now: now + 2000 }).ok,
    ).toBe(false);
    // Expired
    expect(pow.verifySolution(sol, 2, { now: ch.expiresAt + 1000 }).ok).toBe(false);
    // Valid
    expect(pow.verifySolution(sol, 2, { now: now + 2000 }).ok).toBe(true);
    // Replay blocked
    expect(pow.verifySolution(sol, 2, { now: now + 2500 }).ok).toBe(false);
  });

  it('enforces PoW, honeypot, MAX_USERS, and per-user board/list/bookmark/storage quotas', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
      requirePowOnRegister: true,
      powDifficulty: 2,
      maxUsers: 1,
      maxBoardsPerUser: 2,
      maxListsPerUser: 4,
      maxBookmarksPerUser: 6,
    });
    const { app } = await createApp(config);
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/auth/csrf')).body.csrfToken as string;

    // Missing PoW rejected
    const noPow = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ username: 'alice', password: 'strong-password-123' });
    expect(noPow.status).toBe(400);

    // Honeypot filled rejected
    const ch1 = (await agent.get('/api/auth/pow')).body as PowChallengeResponse;
    const botRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        username: 'botuser',
        password: 'strong-password-123',
        website: 'https://spam.example',
        pow: solveInNode(ch1),
      });
    expect(botRes.status).toBe(400);

    // Valid PoW registration succeeds
    const ch2 = (await agent.get('/api/auth/pow')).body as PowChallengeResponse;
    const regOk = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({
        username: 'alice',
        password: 'strong-password-123',
        pow: solveInNode(ch2),
      });
    expect(regOk.status).toBe(201);

    // MAX_USERS=1 blocks second user
    const bob = request.agent(app);
    const csrfBob = (await bob.get('/api/auth/csrf')).body.csrfToken as string;
    const ch3 = (await bob.get('/api/auth/pow')).body as PowChallengeResponse;
    const maxUsersRes = await bob
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfBob)
      .send({
        username: 'bob',
        password: 'strong-password-123',
        pow: solveInNode(ch3),
      });
    expect(maxUsersRes.status).toBe(403);

    // Per-user board cap (starter has 1 board, maxBoardsPerUser=2)
    const csrfAlice = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const b2 = await agent.post('/api/boards').set('X-CSRF-Token', csrfAlice).send({ title: 'B2' });
    expect(b2.status).toBe(201);
    const b3 = await agent.post('/api/boards').set('X-CSRF-Token', csrfAlice).send({ title: 'B3' });
    expect(b3.status).toBe(400);

    // Per-user list cap (starter has 3 lists, maxListsPerUser=4)
    const l4 = await agent.post('/api/lists').set('X-CSRF-Token', csrfAlice).send({ title: 'L4' });
    expect(l4.status).toBe(201);
    const l5 = await agent.post('/api/lists').set('X-CSRF-Token', csrfAlice).send({ title: 'L5' });
    expect(l5.status).toBe(400);

    // Per-user bookmark cap (starter has 5 bookmarks, maxBookmarksPerUser=6)
    const listId = l4.body.list.id as string;
    const addTwo = await agent
      .patch(`/api/lists/${listId}`)
      .set('X-CSRF-Token', csrfAlice)
      .send({
        items: [
          { id: crypto.randomUUID(), title: 'One', url: 'https://one.example' },
          { id: crypto.randomUUID(), title: 'Two', url: 'https://two.example' },
        ],
      });
    expect(addTwo.status).toBe(400);
  });

  it('evicts oldest global favicon cache entries when exceeding host limit', async () => {
    const storage = new UserStorageService(tmpDir);
    await storage.init();
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const cache = new FaviconCacheService(storage, {
      maxDiskHosts: 2,
      checkHostname: async () => ['93.184.216.34'],
      fetchBytes: async () => ({ buffer: png, contentType: 'image/png' }),
    });

    await cache.getFavicon('a.example.com');
    await cache.getFavicon('b.example.com');
    await cache.getFavicon('c.example.com');
    const evicted = await cache.evictDiskCacheIfNeeded();
    expect(evicted).toBe(1);
  });
});
