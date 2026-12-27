import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import { generateStaticHtmlExport, toSafeFileSlug } from '../services/staticHtmlExport.js';
import { UserStorageService } from '../storage/userStorage.js';

describe('Offline Start Page Static HTML Export', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-static-export-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('generates self-contained offline HTML with XSS escaping, inline icons, and no external assets', async () => {
    const storage = new UserStorageService(tmpDir);
    await storage.init();
    const userId = '00000000-0000-4000-8000-000000000001';
    const ws = await storage.seedStarterWorkspace(userId);
    const firstListId = Object.keys(ws.lists)[0];
    ws.lists[firstListId].title = '<script>alert("xss")</script>';
    ws.lists[firstListId].items.push({
      id: '00000000-0000-4000-8000-000000000099',
      title: 'Evil <img src=x>',
      url: 'javascript:alert(1)',
      icon: { type: 'auto', value: '' },
    });

    const { html, filename } = await generateStaticHtmlExport(ws, storage, userId, {
      boardId: ws.config.activeBoardId,
      theme: 'dark',
      includeQuickLinks: true,
      includeSearch: true,
      embedIcons: true,
      openInNewTab: true,
    });

    expect(filename).toBe('sbm-home.html');
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).not.toContain('javascript:alert(1)');
    expect(html).toContain('data:image/svg+xml;base64,');
    expect(html).toContain('id="sbm-filter"');
    expect(toSafeFileSlug('My Work / Ops!')).toBe('my-work-ops');
    expect(toSafeFileSlug('!!!')).toBe('board');

    // Multi-board export with emoji, uploaded icon, tags, notes, alpha-asc, system theme, no borders
    const iconId = '00000000-0000-4000-8000-000000000055';
    await storage.writeUserIcon(userId, iconId, Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'image/png');
    ws.config.boards.push({
      id: '00000000-0000-4000-8000-000000000022',
      title: 'Work',
      columns: [[firstListId]],
    });
    ws.config.sortMode = 'alpha-asc';
    ws.config.showListBorders = false;
    ws.lists[firstListId].icon = { type: 'emoji', value: '🚀' };
    ws.lists[firstListId].items.push(
      {
        id: '00000000-0000-4000-8000-000000000097',
        title: 'Alpha Emoji',
        url: 'https://alpha.example',
        icon: { type: 'emoji', value: '⭐' },
        notes: 'Note text',
        tags: ['work', 'docs'],
      },
      {
        id: '00000000-0000-4000-8000-000000000098',
        title: 'Uploaded Icon',
        url: 'https://beta.example',
        icon: { type: 'upload', value: iconId },
      },
    );

    const multi = await generateStaticHtmlExport(ws, storage, userId, {
      boardId: 'all',
      theme: 'system',
      includeQuickLinks: false,
      includeSearch: false,
      embedIcons: true,
      openInNewTab: false,
    });
    expect(multi.filename).toBe('sbm-all-boards.html');
    expect(multi.html).toContain('data-theme="auto"');
    expect(multi.html).toContain('data:image/png;base64,');
    expect(multi.html).toContain('#work');
    expect(multi.html).toContain('role="tablist"');
  });

  it('serves /api/export/static-html for authenticated users with single or all boards', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);
    const agent = request.agent(app);

    const csrf = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ username: 'alice', password: 'strong-password-123' });

    const res = await agent.get(
      '/api/export/static-html?boardId=all&theme=light&quickLinks=true&search=false&embedIcons=true&newTab=true',
    );
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['content-disposition']).toContain('attachment; filename="sbm-home.html"');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.text).toContain('<!DOCTYPE html>');
    expect(res.text).toContain('data-theme="light"');
    expect(res.text).not.toContain('id="sbm-filter"');
  });
});
