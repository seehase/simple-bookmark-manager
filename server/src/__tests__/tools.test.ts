import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Jimp } from 'jimp';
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

    // Broken link checker skips private/local URLs (SSRF-safe) and rejects empty payloads
    expect(
      (await agent.post('/api/tools/check-links').set('X-CSRF-Token', csrf).send({ urls: [] }))
        .status,
    ).toBe(400);
    const checkRes = await agent
      .post('/api/tools/check-links')
      .set('X-CSRF-Token', csrf)
      .send({ urls: ['http://127.0.0.1:3333', 'http://192.168.0.10', 'http://localhost'] });
    expect(checkRes.status).toBe(200);
    expect(checkRes.body.brokenUrls).toEqual([]);
    expect(checkRes.body.skippedCount).toBe(3);
  });

  it('supports per-user custom icon upload with magic-byte validation, isolation, and SSRF-safe icon URL proxy', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'open',
    });
    const { app } = await createApp(config);

    // Register Alice and Bob
    const alice = request.agent(app);
    const csrfA1 = (await alice.get('/api/auth/csrf')).body.csrfToken as string;
    await alice
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfA1)
      .send({ username: 'alice', password: 'strong-password-123' });
    const csrfA = (await alice.get('/api/auth/csrf')).body.csrfToken as string;

    const bob = request.agent(app);
    const csrfB1 = (await bob.get('/api/auth/csrf')).body.csrfToken as string;
    await bob
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfB1)
      .send({ username: 'bob', password: 'strong-password-123' });

    // Rejects non-image SVG upload
    const svgUpload = await alice
      .post('/api/user-icons/upload')
      .set('X-CSRF-Token', csrfA)
      .send({
        dataBase64: Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64'),
      });
    expect(svgUpload.status).toBe(400);

    // Rejects truncated/corrupt PNG magic header (prevents polyglot/malformed uploads)
    const corruptPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const corruptRes = await alice
      .post('/api/user-icons/upload')
      .set('X-CSRF-Token', csrfA)
      .send({ dataBase64: `data:image/png;base64,${corruptPng.toString('base64')}` });
    expect(corruptRes.status).toBe(400);

    // Accepts valid PNG upload (admin is allowed even when ALLOW_ICON_UPLOADS=false) and re-encodes to clean 64x64 PNG
    const validImage = new Jimp({ width: 128, height: 128, color: 0x3b82f6ff });
    const pngBytes = await validImage.getBuffer('image/png');
    const pngUpload = await alice
      .post('/api/user-icons/upload')
      .set('X-CSRF-Token', csrfA)
      .send({ dataBase64: `data:image/png;base64,${pngBytes.toString('base64')}` });
    expect(pngUpload.status).toBe(201);
    const iconId = pngUpload.body.iconId as string;

    // Alice can fetch her own uploaded icon (re-encoded to <=64x64 PNG)
    const aliceFetch = await alice.get(`/api/user-icons/${iconId}`);
    expect(aliceFetch.status).toBe(200);
    expect(aliceFetch.headers['content-type']).toContain('image/png');
    expect(aliceFetch.headers['x-content-type-options']).toBe('nosniff');
    const decoded = await Jimp.fromBuffer(aliceFetch.body as Buffer);
    expect(decoded.width).toBeLessThanOrEqual(64);
    expect(decoded.height).toBeLessThanOrEqual(64);

    // Bob (non-admin) cannot access Alice's private uploaded icon, upload icons when disabled, proxy URLs when disabled, or clear global favicon cache
    const bobFetch = await bob.get(`/api/user-icons/${iconId}`);
    expect(bobFetch.status).toBe(404);
    const csrfB = (await bob.get('/api/auth/csrf')).body.csrfToken as string;
    expect((await bob.post('/api/favicon/refresh').set('X-CSRF-Token', csrfB)).status).toBe(403);
    expect(
      (
        await bob
          .post('/api/user-icons/upload')
          .set('X-CSRF-Token', csrfB)
          .send({ dataBase64: `data:image/png;base64,${pngBytes.toString('base64')}` })
      ).status,
    ).toBe(403);
    expect((await bob.get('/api/user-icons/proxy?url=https://example.com/icon.png')).status).toBe(
      403,
    );

    // Invalid UUID rejected
    expect((await alice.get('/api/user-icons/not-a-uuid')).status).toBe(400);

    // Per-user icon URL proxy blocks private IPs / non-http URLs
    expect((await alice.get('/api/user-icons/proxy?url=http://127.0.0.1/icon.png')).status).toBe(
      400,
    );
    expect((await alice.get('/api/user-icons/proxy?url=javascript:alert(1)')).status).toBe(400);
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

  it('serves allow-listed Markdown docs publicly and rejects unknown or traversal slugs', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'invite',
    });
    const { app } = await createApp(config);

    const listRes = await request(app).get('/api/docs');
    expect(listRes.status).toBe(200);
    expect(Array.isArray(listRes.body.pages)).toBe(true);
    expect(listRes.body.pages.some((p: { slug: string }) => p.slug === 'user-guide')).toBe(true);

    const guideRes = await request(app).get('/api/docs/user-guide');
    expect(guideRes.status).toBe(200);
    expect(guideRes.body.slug).toBe('user-guide');
    expect(typeof guideRes.body.content).toBe('string');
    expect(guideRes.body.content.length).toBeGreaterThan(20);

    // Path traversal / unknown slugs are strictly rejected
    expect((await request(app).get('/api/docs/does-not-exist')).status).toBe(404);
    expect((await request(app).get('/api/docs/..%2Fpackage.json')).status).toBe(404);
  });

  it('serves optional /data/legal Markdown pages when present and hides them when absent', async () => {
    const config = loadConfig({
      nodeEnv: 'test',
      host: '127.0.0.1',
      dataDir: tmpDir,
      registrationMode: 'invite',
    });
    const { app } = await createApp(config);

    // Absent by default
    const emptyRes = await request(app).get('/api/legal');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.pages).toEqual([]);
    expect((await request(app).get('/api/legal/impressum')).status).toBe(404);

    // Add optional files under <DATA_DIR>/legal/ (including localized .de.md)
    const legalDir = path.join(tmpDir, 'legal');
    await fs.mkdir(legalDir, { recursive: true });
    await fs.writeFile(path.join(legalDir, 'impressum.md'), '# Impressum\n\nMax Mustermann\n');
    await fs.writeFile(path.join(legalDir, 'privacy.md'), '# Privacy\n\nNo tracking.\n');
    await fs.writeFile(path.join(legalDir, 'privacy.de.md'), '# Datenschutz\n\nKein Tracking.\n');

    const listRes = await request(app).get('/api/legal?lang=de');
    expect(listRes.status).toBe(200);
    expect(listRes.body.pages).toEqual([
      { slug: 'impressum', title: 'Impressum' },
      { slug: 'privacy', title: 'Datenschutz' },
    ]);

    const impRes = await request(app).get('/api/legal/impressum?lang=de');
    expect(impRes.status).toBe(200);
    expect(impRes.body.content).toContain('Max Mustermann');

    const privDe = await request(app).get('/api/legal/privacy?lang=de');
    expect(privDe.status).toBe(200);
    expect(privDe.body.content).toContain('Kein Tracking');

    // Localized docs (?lang=de loads docs/de/user-guide.md, falls back to English for others)
    const docDe = await request(app).get('/api/docs/user-guide?lang=de');
    expect(docDe.status).toBe(200);
    expect(docDe.body.content).toContain('Benutzerhandbuch');
    const archFallback = await request(app).get('/api/docs/architecture?lang=de');
    expect(archFallback.status).toBe(200);
    expect(archFallback.body.content.length).toBeGreaterThan(20);

    // Unknown or path-traversal slugs rejected
    expect((await request(app).get('/api/legal/other')).status).toBe(404);
    expect((await request(app).get('/api/legal/..%2Fusers.json')).status).toBe(404);
  });
});
