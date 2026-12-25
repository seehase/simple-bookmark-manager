import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../config.js';
import {
  buildNetscapeHtml,
  parseNetscapeHtml,
  parseNetscapeHtmlBoards,
} from '../routes/toolsRoutes.js';

describe('Tools API (Favicon SSRF, Metadata, Import/Export)', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-tools-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function setupAuthed() {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);
    const agent = request.agent(app);
    const csrf1 = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf1)
      .send({ username: 'alice', password: 'strong-password-123' });
    const csrf = (await agent.get('/api/auth/csrf')).body.csrfToken as string;
    return { agent, csrf };
  }

  it('blocks SSRF attempts on /api/favicon and /api/metadata', async () => {
    const { agent, csrf } = await setupAuthed();

    expect((await agent.get('/api/favicon?domain=127.0.0.1')).status).toBe(400);
    expect((await agent.get('/api/favicon?domain=169.254.169.254')).status).toBe(400);
    expect((await agent.get('/api/favicon?domain=192.168.0.10')).status).toBe(400);
    expect((await agent.get('/api/favicon?domain=localhost')).status).toBe(400);

    expect((await agent.get('/api/metadata?url=file:///etc/passwd')).status).toBe(400);
    expect((await agent.get('/api/metadata?url=http://127.0.0.1:3333/api/health')).status).toBe(
      400,
    );
    expect((await agent.get('/api/metadata?url=http://169.254.169.254/latest')).status).toBe(400);

    // Refresh global favicon cache endpoint
    const refreshRes = await agent.post('/api/favicon/refresh').set('X-CSRF-Token', csrf);
    expect(refreshRes.status).toBe(200);
    expect(typeof refreshRes.body.cacheVersion).toBe('number');
  });

  it('exports JSON and Netscape HTML and imports both while stripping unsafe URLs', async () => {
    const { agent, csrf } = await setupAuthed();

    const jsonExport = await agent.get('/api/export?format=json');
    expect(jsonExport.status).toBe(200);
    expect(jsonExport.headers['content-disposition']).toContain('sbm-backup.json');
    expect(jsonExport.headers['x-content-type-options']).toBe('nosniff');

    const htmlExport = await agent.get('/api/export?format=html');
    expect(htmlExport.status).toBe(200);
    expect(htmlExport.text).toContain('NETSCAPE-Bookmark-file-1');
    expect(htmlExport.text).toContain('https://github.com');

    // Import Netscape HTML containing both valid and javascript: URLs
    const sampleHtml = `
      <DL><p>
        <DT><H3>Imported Folder</H3>
        <DL><p>
          <DT><A HREF="https://example.org">Example Org</A>
          <DT><A HREF="javascript:alert(1)">Evil Link</A>
        </DL><p>
      </DL><p>
    `;
    const htmlImport = await agent
      .post('/api/import')
      .set('X-CSRF-Token', csrf)
      .send({ format: 'html', content: sampleHtml });
    expect(htmlImport.status).toBe(201);
    expect(htmlImport.body).toEqual({
      importedBoards: 0,
      importedLists: 1,
      importedBookmarks: 1,
    });

    // Import multi-board HTML (2-level DL nesting) and Chrome bookmark export
    const multiBoardHtml = `
      <!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3 ADD_DATE=1526742390>Work Board</H3>
        <DL><p>
          <DT><H3>Development</H3>
          <DL><p>
            <DT><A HREF="https://regex101.com/">Regex &amp; Test</A>
            <DT><A HREF="http://192.168.0.10/">Local <span class="x">NAS</span></A>
          </DL><p>
          <DT><H3>Ops</H3>
          <DL><p>
            <DT><A HREF="https://grafana.example.com/">Grafana</A>
          </DL><p>
        </DL><p>
        <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bookmarks Bar</H3>
        <DL><p>
          <DT><A HREF="https://news.ycombinator.com/">HN</A>
          <DT><H3>Reading</H3>
          <DL><p>
            <DT><A HREF="https://wikipedia.org/">Wikipedia</A>
          </DL><p>
        </DL><p>
      </DL><p>
    `;
    const parsedBoards = parseNetscapeHtmlBoards(multiBoardHtml);
    expect(parsedBoards).toHaveLength(2);
    expect(parsedBoards[0].title).toBe('Work Board');
    expect(parsedBoards[0].lists).toHaveLength(2);
    expect(parsedBoards[0].lists[0].items[0].title).toBe('Regex & Test');
    expect(parsedBoards[0].lists[0].items[1].title).toBe('Local NAS');
    expect(parsedBoards[1].title).toBe('Bookmarks Bar');
    expect(parsedBoards[1].lists).toHaveLength(2);

    const multiImport = await agent
      .post('/api/import')
      .set('X-CSRF-Token', csrf)
      .send({ format: 'html', content: multiBoardHtml });
    expect(multiImport.status).toBe(201);
    expect(multiImport.body).toEqual({
      importedBoards: 2,
      importedLists: 4,
      importedBookmarks: 5,
    });

    // Import JSON backup
    const jsonImport = await agent
      .post('/api/import')
      .set('X-CSRF-Token', csrf)
      .send({ format: 'json', content: jsonExport.text });
    expect(jsonImport.status).toBe(201);
    expect(jsonImport.body.importedLists).toBeGreaterThanOrEqual(1);

    // Invalid JSON rejected
    const badJson = await agent
      .post('/api/import')
      .set('X-CSRF-Token', csrf)
      .send({ format: 'json', content: '{not-valid' });
    expect(badJson.status).toBe(400);
  });

  it('escapes HTML entities in Netscape export and parses folders cleanly', () => {
    const html = buildNetscapeHtml([
      {
        id: '00000000-0000-4000-8000-000000000001',
        title: '<script>alert(1)</script>',
        color: '#3b82f6',
        icon: { type: 'auto', value: '' },
        collapsed: false,
        items: [
          {
            id: '00000000-0000-4000-8000-000000000002',
            title: 'A & B',
            url: 'https://example.com',
            icon: { type: 'auto', value: '' },
          },
        ],
      },
    ]);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    const parsed = parseNetscapeHtml(html);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].items).toHaveLength(1);
  });
});
