import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  isSafeHttpUrl,
  type Board,
  type BookmarkItem,
  type BookmarkList,
  type WorkspacePayload,
} from '@sbm/shared';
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
  content: z.string().min(1).max(5_000_000),
});

const IMPORT_COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899'];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#160;|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

export function buildNetscapeHtmlFromWorkspace(workspace: WorkspacePayload): string {
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>SBM Bookmarks</TITLE>',
    '<H1>SBM Bookmarks</H1>',
    '<DL><p>',
  ];
  for (const board of workspace.config.boards) {
    lines.push(`  <DT><H3>${escapeHtml(board.title)}</H3>`);
    lines.push('  <DL><p>');
    for (const listId of board.columns.flat()) {
      const list = workspace.lists[listId];
      if (!list) continue;
      lines.push(`    <DT><H3>${escapeHtml(list.title)}</H3>`);
      lines.push('    <DL><p>');
      for (const item of list.items) {
        if (!isSafeHttpUrl(item.url)) continue;
        lines.push(`      <DT><A HREF="${escapeHtml(item.url)}">${escapeHtml(item.title)}</A>`);
      }
      lines.push('    </DL><p>');
    }
    lines.push('  </DL><p>');
  }
  lines.push('</DL><p>');
  return `${lines.join('\n')}\n`;
}

export interface ParsedImportBoard {
  title: string;
  lists: { title: string; color?: string; items: BookmarkItem[] }[];
}

interface FolderNode {
  title: string;
  items: BookmarkItem[];
  children: FolderNode[];
}

/**
 * Stack-based Netscape Bookmark HTML parser supporting:
 * - Multi-board exports (depth 1 = Boards, depth 2 = Lists/Categories, depth 3+ = flattened)
 * - Chrome / Firefox / Safari bookmark exports (PERSONAL_TOOLBAR_FOLDER + nested folders + top-level links)
 */
export function parseNetscapeHtmlBoards(html: string): ParsedImportBoard[] {
  const root: FolderNode = { title: 'Root', items: [], children: [] };
  const stack: FolderNode[] = [root];
  let pendingFolder: FolderNode | null = null;

  const tokenRegex =
    /<DL[^>]*>|<\/DL>|<H3[^>]*>([\s\S]*?)<\/H3>|<A\b[^>]*\bHREF\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    const token = match[0];
    if (/^<DL/i.test(token)) {
      if (pendingFolder) {
        stack.push(pendingFolder);
        pendingFolder = null;
      }
    } else if (/^<\/DL/i.test(token)) {
      pendingFolder = null;
      if (stack.length > 1) {
        stack.pop();
      }
    } else if (match[1] !== undefined) {
      const title = decodeHtmlEntities(match[1]).slice(0, 60) || 'Imported';
      const node: FolderNode = { title, items: [], children: [] };
      stack[stack.length - 1].children.push(node);
      pendingFolder = node;
    } else if (match[2] !== undefined) {
      const rawUrl = match[2].trim();
      if (!isSafeHttpUrl(rawUrl)) continue;
      const title = decodeHtmlEntities(match[3]).slice(0, 120) || rawUrl;
      stack[stack.length - 1].items.push({
        id: crypto.randomUUID(),
        title,
        url: rawUrl,
        icon: { type: 'auto', value: '' },
      });
    }
  }

  function collectLists(
    node: FolderNode,
    prefix: string,
  ): { title: string; items: BookmarkItem[] }[] {
    const out: { title: string; items: BookmarkItem[] }[] = [];
    const label = prefix ? `${prefix} / ${node.title}` : node.title;
    if (node.items.length > 0) {
      out.push({ title: label.slice(0, 80), items: node.items });
    }
    for (const child of node.children) {
      out.push(...collectLists(child, label));
    }
    return out;
  }

  const boards: ParsedImportBoard[] = [];

  // Check if top-level children represent Boards (have child folders) vs flat Lists
  const hasNestedBoards = root.children.some((c) => c.children.length > 0);

  if (hasNestedBoards) {
    for (const boardNode of root.children) {
      const lists: { title: string; items: BookmarkItem[] }[] = [];
      if (boardNode.items.length > 0) {
        lists.push({ title: boardNode.title.slice(0, 80), items: boardNode.items });
      }
      for (const child of boardNode.children) {
        lists.push(...collectLists(child, ''));
      }
      if (lists.length > 0) {
        boards.push({ title: boardNode.title.slice(0, 60), lists });
      }
    }
    if (root.items.length > 0) {
      boards.push({
        title: 'Imported',
        lists: [{ title: 'Bookmarks', items: root.items }],
      });
    }
  } else {
    const lists: { title: string; items: BookmarkItem[] }[] = [];
    if (root.items.length > 0) {
      lists.push({ title: 'Imported', items: root.items });
    }
    for (const child of root.children) {
      if (child.items.length > 0) {
        lists.push({ title: child.title.slice(0, 80), items: child.items });
      }
    }
    if (lists.length > 0) {
      boards.push({ title: 'Imported', lists });
    }
  }

  return boards;
}

/**
 * Legacy flat-list helper kept for compatibility and simple HTML snippets.
 */
export function parseNetscapeHtml(html: string): { title: string; items: BookmarkItem[] }[] {
  return parseNetscapeHtmlBoards(html).flatMap((b) => b.lists);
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
      const html = buildNetscapeHtmlFromWorkspace(result.workspace);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="sbm-bookmarks.html"');
      res.send(html);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sbm-backup.json"');
    res.send(`${JSON.stringify(result.workspace, null, 2)}\n`);
  });

  // POST /api/import — import JSON backup or Netscape HTML (multi-board or Chrome)
  router.post('/import', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = importBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid import payload' });
      return;
    }

    const userId = req.user!.id;
    let importedBoards: ParsedImportBoard[] = [];

    if (parsed.data.format === 'html') {
      importedBoards = parseNetscapeHtmlBoards(parsed.data.content);
    } else {
      try {
        const json = JSON.parse(parsed.data.content) as {
          lists?: Record<string, Partial<BookmarkList>>;
        };
        const lists: { title: string; color?: string; items: BookmarkItem[] }[] = [];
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
              lists.push({
                title: rawList.title.slice(0, 80),
                color: typeof rawList.color === 'string' ? rawList.color : '#3b82f6',
                items: safeItems,
              });
            }
          }
        }
        if (lists.length > 0) {
          importedBoards = [{ title: 'Imported', lists }];
        }
      } catch {
        res.status(400).json({ error: 'Invalid JSON backup format' });
        return;
      }
    }

    if (importedBoards.length === 0) {
      res.status(400).json({ error: 'No valid bookmarks found to import' });
      return;
    }

    const summary = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;

      const nextBoards: Board[] = [...current.boards];
      let addedBoards = 0;
      let addedLists = 0;
      let addedBookmarks = 0;
      let lastCreatedBoardId = current.activeBoardId;

      const createAsNewBoards =
        importedBoards.length > 1 ||
        (importedBoards.length === 1 && importedBoards[0].title !== 'Imported');

      for (const boardGroup of importedBoards) {
        if (createAsNewBoards && nextBoards.length < 30) {
          const columns: string[][] = Array.from({ length: current.columnCount }, () => []);
          let colCursor = 0;
          for (const group of boardGroup.lists.slice(0, 100)) {
            const list: BookmarkList = {
              id: crypto.randomUUID(),
              title: group.title,
              color: /^#[0-9a-fA-F]{6}$/.test(group.color ?? '')
                ? group.color!
                : IMPORT_COLORS[addedLists % IMPORT_COLORS.length],
              icon: { type: 'auto', value: '' },
              collapsed: false,
              items: group.items.slice(0, 500),
            };
            await storage.writeList(userId, list);
            columns[colCursor % columns.length].push(list.id);
            colCursor += 1;
            addedLists += 1;
            addedBookmarks += list.items.length;
          }
          const newBoard: Board = {
            id: crypto.randomUUID(),
            title: boardGroup.title.slice(0, 60),
            columns,
          };
          nextBoards.push(newBoard);
          lastCreatedBoardId = newBoard.id;
          addedBoards += 1;
        } else {
          // Append into active board
          const activeIdx = Math.max(
            0,
            nextBoards.findIndex((b) => b.id === current.activeBoardId),
          );
          const board = nextBoards[activeIdx];
          const nextColumns = board.columns.map((c) => [...c]);
          for (const group of boardGroup.lists.slice(0, 100)) {
            const list: BookmarkList = {
              id: crypto.randomUUID(),
              title: group.title,
              color: /^#[0-9a-fA-F]{6}$/.test(group.color ?? '')
                ? group.color!
                : IMPORT_COLORS[addedLists % IMPORT_COLORS.length],
              icon: { type: 'auto', value: '' },
              collapsed: false,
              items: group.items.slice(0, 500),
            };
            await storage.writeList(userId, list);
            nextColumns[addedLists % nextColumns.length].push(list.id);
            addedLists += 1;
            addedBookmarks += list.items.length;
          }
          nextBoards[activeIdx] = { ...board, columns: nextColumns };
        }
      }

      await storage.writeUserConfig(userId, {
        ...current,
        activeBoardId: lastCreatedBoardId,
        boards: nextBoards,
      });

      return {
        importedBoards: addedBoards,
        importedLists: addedLists,
        importedBookmarks: addedBookmarks,
      };
    });

    if (!summary) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    res.status(201).json(summary);
  });

  return router;
}
