import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { isSafeHttpUrl, type BookmarkItem, type BookmarkList } from '@sbm/shared';
import type { AppConfig } from '../config.js';
import type { AuthService } from '../auth/authService.js';
import { createRequireAuth, type AuthenticatedRequest } from '../auth/middleware.js';
import type { UserStorageService } from '../storage/userStorage.js';
import {
  SsrfError,
  assertPublicHostname,
  detectImageContentType,
  extractHtmlTitle,
  safeFetchBytes,
} from '../security/safeFetch.js';

const DOMAIN_REGEX = /^[a-zA-Z0-9.-]{1,253}$/;

const importBodySchema = z.object({
  format: z.enum(['json', 'html']),
  content: z.string().min(1).max(2_000_000),
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildNetscapeHtml(lists: BookmarkList[]): string {
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>SBM Bookmarks</TITLE>',
    '<H1>SBM Bookmarks</H1>',
    '<DL><p>',
  ];
  for (const list of lists) {
    lines.push(`  <DT><H3>${escapeHtml(list.title)}</H3>`);
    lines.push('  <DL><p>');
    for (const item of list.items) {
      if (!isSafeHttpUrl(item.url)) continue;
      lines.push(`    <DT><A HREF="${escapeHtml(item.url)}">${escapeHtml(item.title)}</A>`);
    }
    lines.push('  </DL><p>');
  }
  lines.push('</DL><p>');
  return `${lines.join('\n')}\n`;
}

export function parseNetscapeHtml(html: string): { title: string; items: BookmarkItem[] }[] {
  const groups: { title: string; items: BookmarkItem[] }[] = [];
  let current: { title: string; items: BookmarkItem[] } = { title: 'Imported', items: [] };

  const tokenRegex = /<H3[^>]*>([\s\S]*?)<\/H3>|<A[^>]*HREF="([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    if (match[1] !== undefined) {
      if (current.items.length > 0) {
        groups.push(current);
      }
      const folderTitle =
        match[1]
          .replace(/<[^>]+>/g, '')
          .trim()
          .slice(0, 80) || 'Imported';
      current = { title: folderTitle, items: [] };
    } else if (match[2] !== undefined) {
      const rawUrl = match[2].trim();
      if (!isSafeHttpUrl(rawUrl)) continue;
      const rawTitle =
        match[3]
          .replace(/<[^>]+>/g, '')
          .trim()
          .slice(0, 120) || rawUrl;
      current.items.push({
        id: crypto.randomUUID(),
        title: rawTitle,
        url: rawUrl,
        icon: { type: 'auto', value: '' },
      });
    }
  }
  if (current.items.length > 0) {
    groups.push(current);
  }
  return groups;
}

export function createToolsRouter(
  storage: UserStorageService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, config);

  router.use(requireAuth);

  // GET /api/favicon?domain=example.com
  router.get('/favicon', async (req: AuthenticatedRequest, res: Response) => {
    const domain = String(req.query.domain ?? '')
      .trim()
      .toLowerCase();
    if (!DOMAIN_REGEX.test(domain)) {
      res.status(400).json({ error: 'Invalid domain' });
      return;
    }

    try {
      await assertPublicHostname(domain);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked domain' });
      return;
    }

    const hash = crypto.createHash('sha256').update(domain).digest('hex');
    const cachePath = storage.resolveInsideRoot('cache', 'favicons', `${hash}.bin`);
    const metaPath = storage.resolveInsideRoot('cache', 'favicons', `${hash}.type`);

    try {
      const [cachedBuf, cachedType] = await Promise.all([
        fs.readFile(cachePath),
        fs.readFile(metaPath, 'utf-8'),
      ]);
      res.setHeader('Content-Type', cachedType.trim());
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.send(cachedBuf);
      return;
    } catch {
      // cache miss
    }

    try {
      const { buffer } = await safeFetchBytes(`https://${domain}/favicon.ico`, {
        maxBytes: 64 * 1024,
        timeoutMs: 3000,
      });
      const mime = detectImageContentType(buffer);
      if (!mime) {
        res.status(404).end();
        return;
      }

      await fs.mkdir(path.dirname(cachePath), { recursive: true });
      await Promise.all([
        fs.writeFile(cachePath, buffer, { mode: 0o600 }),
        fs.writeFile(metaPath, mime, { encoding: 'utf-8', mode: 0o600 }),
      ]);

      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.send(buffer);
    } catch (err) {
      if (err instanceof SsrfError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(404).end();
    }
  });

  // GET /api/metadata?url=https://example.com
  router.get('/metadata', async (req: AuthenticatedRequest, res: Response) => {
    const rawUrl = String(req.query.url ?? '').trim();
    if (!isSafeHttpUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid http(s) URL' });
      return;
    }

    try {
      const { buffer } = await safeFetchBytes(rawUrl, {
        maxBytes: 128 * 1024,
        timeoutMs: 3000,
      });
      const title = extractHtmlTitle(buffer.toString('utf-8'));
      res.json({ title });
    } catch (err) {
      if (err instanceof SsrfError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.json({ title: null });
    }
  });

  // GET /api/export?format=json|html
  router.get('/export', async (req: AuthenticatedRequest, res: Response) => {
    const format = String(req.query.format ?? 'json').toLowerCase();
    const userId = req.user!.id;
    const result = await storage.readWorkspace(userId);
    if (!result) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (format === 'html') {
      const html = buildNetscapeHtml(Object.values(result.workspace.lists));
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="sbm-bookmarks.html"');
      res.send(html);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sbm-backup.json"');
    res.send(`${JSON.stringify(result.workspace, null, 2)}\n`);
  });

  // POST /api/import — import JSON backup or Netscape HTML bookmarks
  router.post('/import', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = importBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid import payload' });
      return;
    }

    const userId = req.user!.id;
    let importedGroups: { title: string; color?: string; items: BookmarkItem[] }[] = [];

    if (parsed.data.format === 'html') {
      importedGroups = parseNetscapeHtml(parsed.data.content);
    } else {
      try {
        const json = JSON.parse(parsed.data.content) as {
          lists?: Record<string, Partial<BookmarkList>>;
        };
        if (json.lists && typeof json.lists === 'object') {
          for (const rawList of Object.values(json.lists)) {
            if (!rawList || typeof rawList.title !== 'string' || !Array.isArray(rawList.items)) {
              continue;
            }
            const safeItems: BookmarkItem[] = rawList.items
              .filter((it) => it && typeof it.url === 'string' && isSafeHttpUrl(it.url))
              .map((it) => ({
                id: crypto.randomUUID(),
                title: String(it.title ?? it.url).slice(0, 120),
                url: it.url,
                icon: { type: 'auto', value: '' },
              }));
            if (safeItems.length > 0) {
              importedGroups.push({
                title: rawList.title.slice(0, 80),
                color: typeof rawList.color === 'string' ? rawList.color : '#3b82f6',
                items: safeItems,
              });
            }
          }
        }
      } catch {
        res.status(400).json({ error: 'Invalid JSON backup format' });
        return;
      }
    }

    if (importedGroups.length === 0) {
      res.status(400).json({ error: 'No valid bookmarks found to import' });
      return;
    }

    const summary = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;

      const boardIdx = current.boards.findIndex((b) => b.id === current.activeBoardId);
      const targetBoardIdx = boardIdx === -1 ? 0 : boardIdx;
      const board = current.boards[targetBoardIdx];
      const nextColumns = board.columns.map((c) => [...c]);

      let addedLists = 0;
      let addedBookmarks = 0;

      for (const group of importedGroups.slice(0, 50)) {
        const list: BookmarkList = {
          id: crypto.randomUUID(),
          title: group.title,
          color: /^#[0-9a-fA-F]{6}$/.test(group.color ?? '') ? group.color! : '#3b82f6',
          icon: { type: 'auto', value: '' },
          collapsed: false,
          items: group.items.slice(0, 500),
        };
        await storage.writeList(userId, list);
        const colIdx = addedLists % nextColumns.length;
        nextColumns[colIdx].push(list.id);
        addedLists += 1;
        addedBookmarks += list.items.length;
      }

      const nextBoards = [...current.boards];
      nextBoards[targetBoardIdx] = { ...board, columns: nextColumns };
      await storage.writeUserConfig(userId, { ...current, boards: nextBoards });

      return { importedLists: addedLists, importedBookmarks: addedBookmarks };
    });

    if (!summary) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    res.status(201).json(summary);
  });

  return router;
}
