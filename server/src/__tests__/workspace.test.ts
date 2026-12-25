import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';

describe('Workspace, Boards & Lists API', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-workspace-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function createAuthenticatedAgent(app: Parameters<typeof request>[0], username: string) {
    const agent = request.agent(app);
    const csrf1 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    const reg = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf1)
      .send({ username, password: 'strong-password-123' });
    expect(reg.status).toBe(201);
    const csrf = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    return { agent, csrf };
  }

  it('loads workspace with ETag/304 and enforces per-user isolation', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);

    // Unauthenticated request rejected
    const unauth = await request(app).get('/api/workspace');
    expect(unauth.status).toBe(401);

    const { agent: alice, csrf: aliceCsrf } = await createAuthenticatedAgent(app, 'alice');
    const { agent: bob, csrf: bobCsrf } = await createAuthenticatedAgent(app, 'bob');

    const ws1 = await alice.get('/api/workspace');
    expect(ws1.status).toBe(200);
    expect(ws1.headers.etag).toBeTruthy();
    expect(ws1.body.config.boards).toHaveLength(1);

    // ETag match returns 304
    const ws304 = await alice.get('/api/workspace').set('If-None-Match', ws1.headers.etag);
    expect(ws304.status).toBe(304);

    // Bob cannot modify or delete Alice's list
    const aliceListId = Object.keys(ws1.body.lists)[0];
    const bobPatch = await bob
      .patch(`/api/lists/${aliceListId}`)
      .set('X-CSRF-Token', bobCsrf)
      .send({ title: 'Hacked' });
    expect(bobPatch.status).toBe(404);

    const bobDelete = await bob.delete(`/api/lists/${aliceListId}`).set('X-CSRF-Token', bobCsrf);
    expect(bobDelete.status).toBe(404);

    // Alice can update her own list
    const alicePatch = await alice
      .patch(`/api/lists/${aliceListId}`)
      .set('X-CSRF-Token', aliceCsrf)
      .send({ title: 'My List', collapsed: true });
    expect(alicePatch.status).toBe(200);
    expect(alicePatch.body.list.title).toBe('My List');
    expect(alicePatch.body.list.collapsed).toBe(true);
  });

  it('supports boards CRUD, column resizing, lists CRUD, and atomic cross-list move-item', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);
    const { agent, csrf } = await createAuthenticatedAgent(app, 'alice');

    // Create a second board
    const createBoard = await agent
      .post('/api/boards')
      .set('X-CSRF-Token', csrf)
      .send({ title: 'Work' });
    expect(createBoard.status).toBe(201);
    const workBoardId = createBoard.body.board.id as string;

    // Rename board
    const patchBoard = await agent
      .patch(`/api/boards/${workBoardId}`)
      .set('X-CSRF-Token', csrf)
      .send({ title: 'Work & Ops' });
    expect(patchBoard.status).toBe(200);
    expect(patchBoard.body.board.title).toBe('Work & Ops');

    // Create two lists on the Work board
    const itemId = crypto.randomUUID();
    const listARes = await agent
      .post('/api/lists')
      .set('X-CSRF-Token', csrf)
      .send({
        boardId: workBoardId,
        columnIndex: 0,
        title: 'List A',
        color: '#ef4444',
        items: [{ id: itemId, title: 'Docs', url: 'https://example.com/docs' }],
      });
    expect(listARes.status).toBe(201);
    const listAId = listARes.body.list.id as string;

    const listBRes = await agent.post('/api/lists').set('X-CSRF-Token', csrf).send({
      boardId: workBoardId,
      columnIndex: 1,
      title: 'List B',
      color: '#10b981',
    });
    expect(listBRes.status).toBe(201);
    const listBId = listBRes.body.list.id as string;

    // Move item from List A to List B
    const moveRes = await agent.post('/api/lists/move-item').set('X-CSRF-Token', csrf).send({
      sourceListId: listAId,
      targetListId: listBId,
      itemId,
      targetIndex: 0,
    });
    expect(moveRes.status).toBe(200);
    expect(moveRes.body.sourceList.items).toHaveLength(0);
    expect(moveRes.body.targetList.items).toHaveLength(1);
    expect(moveRes.body.targetList.items[0].id).toBe(itemId);

    // Resize columns via /api/config
    const cfgRes = await agent
      .patch('/api/config')
      .set('X-CSRF-Token', csrf)
      .send({ theme: 'dark', columnCount: 2 });
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.config.theme).toBe('dark');
    expect(cfgRes.body.config.columnCount).toBe(2);

    // Delete List A
    const delList = await agent.delete(`/api/lists/${listAId}`).set('X-CSRF-Token', csrf);
    expect(delList.status).toBe(200);

    // Delete Work board
    const delBoard = await agent.delete(`/api/boards/${workBoardId}`).set('X-CSRF-Token', csrf);
    expect(delBoard.status).toBe(200);
    expect(delBoard.body.config.boards).toHaveLength(1);

    // Cannot delete last remaining board
    const lastBoardId = delBoard.body.config.boards[0].id as string;
    const delLast = await agent.delete(`/api/boards/${lastBoardId}`).set('X-CSRF-Token', csrf);
    expect(delLast.status).toBe(400);
  });

  it('rejects path-traversal and invalid UUIDs in route params', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);
    const { agent, csrf } = await createAuthenticatedAgent(app, 'alice');

    const badList = await agent
      .patch('/api/lists/not-a-uuid')
      .set('X-CSRF-Token', csrf)
      .send({ title: 'X' });
    expect(badList.status).toBe(400);

    const badBoard = await agent.delete('/api/boards/not-a-uuid').set('X-CSRF-Token', csrf);
    expect(badBoard.status).toBe(400);

    const badConfig = await agent
      .patch('/api/config')
      .set('X-CSRF-Token', csrf)
      .send({ columnCount: 99 });
    expect(badConfig.status).toBe(400);

    const missingBoard = await agent
      .patch(`/api/boards/${crypto.randomUUID()}`)
      .set('X-CSRF-Token', csrf)
      .send({ title: 'Ghost' });
    expect(missingBoard.status).toBe(404);

    const badListPost = await agent
      .post('/api/lists')
      .set('X-CSRF-Token', csrf)
      .send({ title: '' });
    expect(badListPost.status).toBe(400);

    const missingMove = await agent.post('/api/lists/move-item').set('X-CSRF-Token', csrf).send({
      sourceListId: crypto.randomUUID(),
      targetListId: crypto.randomUUID(),
      itemId: crypto.randomUUID(),
      targetIndex: 0,
    });
    expect(missingMove.status).toBe(404);
  });

  it('supports moving and copying a list between boards', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);
    const { agent, csrf } = await createAuthenticatedAgent(app, 'alice');

    const initialWs = await agent.get('/api/workspace');
    const homeBoardId = initialWs.body.config.boards[0].id as string;
    const sourceListId = initialWs.body.config.boards[0].columns[0][0] as string;

    const workBoardRes = await agent
      .post('/api/boards')
      .set('X-CSRF-Token', csrf)
      .send({ title: 'Work' });
    expect(workBoardRes.status).toBe(201);
    const workBoardId = workBoardRes.body.board.id as string;

    // Copy list to Work board (column 1)
    const copyRes = await agent
      .post(`/api/lists/${sourceListId}/transfer`)
      .set('X-CSRF-Token', csrf)
      .send({ targetBoardId: workBoardId, mode: 'copy', targetColumnIndex: 1 });
    expect(copyRes.status).toBe(201);
    const copiedListId = copyRes.body.list.id as string;
    expect(copiedListId).not.toBe(sourceListId);
    const workBoardAfterCopy = copyRes.body.config.boards.find(
      (b: { id: string }) => b.id === workBoardId,
    );
    expect(workBoardAfterCopy.columns[1]).toContain(copiedListId);
    const homeBoardAfterCopy = copyRes.body.config.boards.find(
      (b: { id: string }) => b.id === homeBoardId,
    );
    expect(homeBoardAfterCopy.columns[0]).toContain(sourceListId);

    // Move original list to Work board (column 0)
    const moveRes = await agent
      .post(`/api/lists/${sourceListId}/transfer`)
      .set('X-CSRF-Token', csrf)
      .send({ targetBoardId: workBoardId, mode: 'move', targetColumnIndex: 0 });
    expect(moveRes.status).toBe(200);
    const homeBoardAfterMove = moveRes.body.config.boards.find(
      (b: { id: string }) => b.id === homeBoardId,
    );
    expect(homeBoardAfterMove.columns.flat()).not.toContain(sourceListId);
    const workBoardAfterMove = moveRes.body.config.boards.find(
      (b: { id: string }) => b.id === workBoardId,
    );
    expect(workBoardAfterMove.columns[0]).toContain(sourceListId);

    // Invalid IDs / missing target board rejected cleanly
    expect(
      (
        await agent
          .post('/api/lists/not-a-uuid/transfer')
          .set('X-CSRF-Token', csrf)
          .send({ targetBoardId: workBoardId, mode: 'move' })
      ).status,
    ).toBe(400);
    expect(
      (
        await agent
          .post(`/api/lists/${sourceListId}/transfer`)
          .set('X-CSRF-Token', csrf)
          .send({ targetBoardId: crypto.randomUUID(), mode: 'move' })
      ).status,
    ).toBe(404);
  });

  it('archives deleted boards and lists to Trash and supports restore, permanent delete, and empty', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);
    const { agent, csrf } = await createAuthenticatedAgent(app, 'alice');

    // Create a second board and a list in it
    const workRes = await agent
      .post('/api/boards')
      .set('X-CSRF-Token', csrf)
      .send({ title: 'Work' });
    const workBoardId = workRes.body.board.id as string;

    const listRes = await agent
      .post('/api/lists')
      .set('X-CSRF-Token', csrf)
      .send({
        boardId: workBoardId,
        title: 'Ops',
        columnIndex: 0,
        items: [
          {
            id: crypto.randomUUID(),
            title: 'Grafana',
            url: 'https://grafana.example.com',
            icon: { type: 'auto', value: '' },
          },
        ],
      });
    const listId = listRes.body.list.id as string;
    const itemId = listRes.body.list.items[0].id as string;

    // Delete single bookmark -> archived in Trash, then restore via DnD targetListId
    expect(
      (await agent.delete(`/api/lists/${listId}/items/${itemId}`).set('X-CSRF-Token', csrf)).status,
    ).toBe(200);
    const trashBm = await agent.get('/api/trash');
    expect(trashBm.body.items).toHaveLength(1);
    expect(trashBm.body.items[0].type).toBe('bookmark');
    const bmEntryId = trashBm.body.items[0].id as string;
    const restoredBm = await agent
      .post(`/api/trash/${bmEntryId}/restore`)
      .set('X-CSRF-Token', csrf)
      .send({ targetListId: listId, targetIndex: 0 });
    expect(restoredBm.status).toBe(200);
    expect(restoredBm.body.workspace.lists[listId].items[0].title).toBe('Grafana');

    // Delete list -> archived in Trash
    expect((await agent.delete(`/api/lists/${listId}`).set('X-CSRF-Token', csrf)).status).toBe(200);
    const trash1 = await agent.get('/api/trash');
    expect(trash1.status).toBe(200);
    expect(trash1.body.items).toHaveLength(1);
    expect(trash1.body.items[0].type).toBe('list');
    const listEntryId = trash1.body.items[0].id as string;

    // Restore list from Trash
    const restoredListRes = await agent
      .post(`/api/trash/${listEntryId}/restore`)
      .set('X-CSRF-Token', csrf);
    expect(restoredListRes.status).toBe(200);
    expect(restoredListRes.body.workspace.lists[listId]?.title).toBe('Ops');

    // Delete board -> archived in Trash with its lists
    expect(
      (await agent.delete(`/api/boards/${workBoardId}`).set('X-CSRF-Token', csrf)).status,
    ).toBe(200);
    const trash2 = await agent.get('/api/trash');
    expect(trash2.body.items).toHaveLength(1);
    expect(trash2.body.items[0].type).toBe('board');
    const boardEntryId = trash2.body.items[0].id as string;

    // Restore board from Trash
    const restoredBoardRes = await agent
      .post(`/api/trash/${boardEntryId}/restore`)
      .set('X-CSRF-Token', csrf);
    expect(restoredBoardRes.status).toBe(200);
    expect(
      restoredBoardRes.body.workspace.config.boards.some(
        (b: { id: string }) => b.id === workBoardId,
      ),
    ).toBe(true);
    expect(restoredBoardRes.body.workspace.lists[listId]?.title).toBe('Ops');

    // Delete list again, then permanently delete and test empty Trash
    await agent.delete(`/api/lists/${listId}`).set('X-CSRF-Token', csrf);
    const trash3 = await agent.get('/api/trash');
    const permId = trash3.body.items[0].id as string;
    expect((await agent.delete(`/api/trash/${permId}`).set('X-CSRF-Token', csrf)).status).toBe(200);
    expect((await agent.delete('/api/trash/not-a-uuid').set('X-CSRF-Token', csrf)).status).toBe(
      400,
    );
    expect(
      (await agent.post('/api/trash/not-a-uuid/restore').set('X-CSRF-Token', csrf)).status,
    ).toBe(400);
    expect((await agent.delete('/api/trash').set('X-CSRF-Token', csrf)).status).toBe(200);
    expect((await agent.get('/api/trash')).body.items).toHaveLength(0);
  });
});
