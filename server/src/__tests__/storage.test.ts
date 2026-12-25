import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PathSecurityError, UserStorageService } from '../storage/userStorage.js';

describe('UserStorageService', () => {
  let tmpDir: string;
  let storage: UserStorageService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-storage-test-'));
    storage = new UserStorageService(tmpDir);
    await storage.init();
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('rejects non-UUID identifiers and path traversal attempts', () => {
    expect(() => storage.assertUuid('../etc/passwd')).toThrow(PathSecurityError);
    expect(() => storage.assertUuid('not-a-uuid')).toThrow(PathSecurityError);
    expect(() => storage.resolveInsideRoot('..', 'outside.json')).toThrow(PathSecurityError);
    expect(() => storage.resolveInsideRoot('users', '..', '..', 'escape')).toThrow(
      PathSecurityError,
    );
  });

  it('seeds a starter workspace and computes stable then updated ETags', async () => {
    const userId = crypto.randomUUID();
    const seeded = await storage.seedStarterWorkspace(userId);
    expect(seeded.config.boards).toHaveLength(1);
    expect(Object.keys(seeded.lists)).toHaveLength(3);

    const first = await storage.readWorkspace(userId);
    const second = await storage.readWorkspace(userId);
    expect(first).not.toBeNull();
    expect(first?.etag).toBe(second?.etag);

    const firstListId = Object.keys(seeded.lists)[0];
    const updatedList = { ...seeded.lists[firstListId], title: 'Renamed List' };
    await storage.writeList(userId, updatedList);

    const third = await storage.readWorkspace(userId);
    expect(third?.etag).not.toBe(first?.etag);
    expect(third?.workspace.lists[firstListId].title).toBe('Renamed List');
  });

  it('serializes concurrent mutations with per-key lock', async () => {
    const order: number[] = [];
    await Promise.all([
      storage.withLock('u1', async () => {
        await new Promise((r) => setTimeout(r, 25));
        order.push(1);
      }),
      storage.withLock('u1', async () => {
        order.push(2);
      }),
      storage.withLock('u1', async () => {
        order.push(3);
      }),
    ]);
    expect(order).toEqual([1, 2, 3]);
  });

  it('reads/writes users, sessions, and deletes lists safely', async () => {
    expect(await storage.readUsers()).toEqual([]);
    expect(await storage.readSessions()).toEqual([]);

    const userId = crypto.randomUUID();
    const seeded = await storage.seedStarterWorkspace(userId);
    const listId = Object.keys(seeded.lists)[0];

    expect(await storage.deleteList(userId, listId)).toBe(true);
    expect(await storage.deleteList(userId, listId)).toBe(false);
    expect(await storage.readList(userId, listId)).toBeNull();
  });
});
