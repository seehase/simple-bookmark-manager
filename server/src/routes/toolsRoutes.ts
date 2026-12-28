import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Board,
  type BookmarkItem,
  type BookmarkList,
  isSafeHttpUrl,
  SUPPORTED_LOCALES,
  type SupportedLocale,
  UUID_REGEX,
  type WorkspacePayload,
} from '@sbm/shared';
import { type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { Jimp } from 'jimp';
import { z } from 'zod';
import type { AuthService } from '../auth/authService.js';
import { type AuthenticatedRequest, createRequireAuth, getAuthUser } from '../auth/middleware.js';
import type { AppConfig } from '../config.js';
import {
  assertPublicHostname,
  detectImageContentType,
  extractHtmlTitle,
  SsrfError,
  safeFetchBytes,
} from '../security/safeFetch.js';
import { buildMonogramSvg, FaviconCacheService } from '../services/faviconCache.js';
import { generateStaticHtmlExport } from '../services/staticHtmlExport.js';
import type { UserStorageService } from '../storage/userStorage.js';

const DOMAIN_REGEX = /^[a-zA-Z0-9.-]{1,253}$/;
const MAX_UPLOAD_ICON_BYTES = 512 * 1024;
const MAX_PASSTHROUGH_ICON_BYTES = 64 * 1024;
const MAX_USER_UPLOADED_ICONS = 50;

/**
 * Decodes uploaded raster icons via pure-JS Jimp and re-encodes them as a clean
 * max 64x64 PNG — stripping EXIF metadata, polyglot payloads, and malformed chunks.
 */
async function sanitizeUploadedIcon(
  buffer: Buffer,
  detectedMime: string,
): Promise<{ buffer: Buffer; mime: string } | null> {
  try {
    const image = await Jimp.fromBuffer(buffer);
    if (image.width > 64 || image.height > 64) {
      image.scaleToFit({ w: 64, h: 64 });
    }
    const cleanPng = await image.getBuffer('image/png');
    return { buffer: cleanPng, mime: 'image/png' };
  } catch {
    // Jimp decodes PNG, JPEG, GIF, BMP, TIFF natively; for valid ICO/WebP magic-byte
    // buffers that Jimp cannot decode, allow strictly under 64 KB.
    if (
      (detectedMime === 'image/x-icon' || detectedMime === 'image/webp') &&
      buffer.length <= MAX_PASSTHROUGH_ICON_BYTES
    ) {
      return { buffer, mime: detectedMime };
    }
    return null;
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.resolve(__dirname, '..', '..', '..', 'docs');

const ALLOWED_LEGAL_PAGES: ReadonlyArray<{
  slug: 'impressum' | 'privacy';
  titles: Record<SupportedLocale, string>;
  fileBase: string;
}> = [
  {
    slug: 'impressum',
    titles: {
      en: 'Legal Notice',
      de: 'Impressum',
      fr: 'Mentions légales',
      es: 'Aviso legal',
      nl: 'Colofon',
    },
    fileBase: 'impressum',
  },
  {
    slug: 'privacy',
    titles: {
      en: 'Privacy Policy',
      de: 'Datenschutz',
      fr: 'Confidentialité',
      es: 'Privacidad',
      nl: 'Privacy',
    },
    fileBase: 'privacy',
  },
];

function parseQueryLang(raw: unknown): SupportedLocale {
  const s = String(raw ?? 'en')
    .trim()
    .toLowerCase();
  return (SUPPORTED_LOCALES as readonly string[]).includes(s) ? (s as SupportedLocale) : 'en';
}

async function resolveLegalFile(
  storage: UserStorageService,
  fileBase: string,
  lang: SupportedLocale,
): Promise<string | null> {
  const candidates = [`${fileBase}.${lang}.md`, `${fileBase}.md`];
  for (const name of candidates) {
    const target = storage.resolveInsideRoot('legal', name);
    try {
      const stat = await fs.stat(target);
      if (stat.isFile() && stat.size > 0 && stat.size <= MAX_LEGAL_FILE_BYTES) {
        return target;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

const MAX_LEGAL_FILE_BYTES = 256 * 1024;

const ALLOWED_DOC_PAGES: ReadonlyArray<{
  slug: string;
  title: string;
  description: string;
  file: string;
}> = [
  {
    slug: 'user-guide',
    title: 'User Guide',
    description: 'Boards, lists, bookmarks, drag-and-drop, Trash, search, and settings',
    file: 'user-guide.md',
  },
  {
    slug: 'local-container',
    title: 'Local Container Testing',
    description: 'Running SBM locally with Podman (macOS) or Docker Compose',
    file: 'local-container.md',
  },
  {
    slug: 'vserver-deployment',
    title: 'vServer Deployment',
    description: 'Production deployment with GHCR, Docker Compose, and HTTPS',
    file: 'vserver-deployment.md',
  },
  {
    slug: 'architecture',
    title: 'Architecture',
    description: 'System design, storage model, security boundaries, and API overview',
    file: 'architecture.md',
  },
  {
    slug: 'implementation',
    title: 'Implementation Guide',
    description: 'Developer setup, scripts, testing, and contributing guidelines',
    file: 'implementation.md',
  },
  {
    slug: 'contributing',
    title: 'How to Contribute',
    description: 'Forking, branching, local testing, Conventional Commits, and opening PRs',
    file: 'contributing.md',
  },
];

const uploadIconSchema = z.object({
  dataBase64: z.string().min(8).max(750_000),
});

const importBodySchema = z.object({
  format: z.enum(['json', 'html']),
  content: z.string().min(1).max(5_000_000),
});

const checkLinksSchema = z.object({
  urls: z.array(z.string().trim().min(1).max(2048)).min(1).max(150),
});

async function checkSinglePublicUrl(rawUrl: string): Promise<'ok' | 'broken' | 'skipped'> {
  if (!isSafeHttpUrl(rawUrl)) return 'skipped';
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= 3; hop += 1) {
    if (!isSafeHttpUrl(currentUrl)) return 'skipped';
    const parsed = new URL(currentUrl);
    try {
      await assertPublicHostname(parsed.hostname);
    } catch {
      // Never probe private/local/VPN hosts; skip so intranet bookmarks aren't marked broken
      return 'skipped';
    }

    const probe = async (method: 'HEAD' | 'GET') => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        return await fetch(currentUrl, {
          method,
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'SBM-Bookmark-Manager/0.3' },
        });
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let res = await probe('HEAD');
      if (res.status === 405 || res.status === 403 || res.status === 501) {
        res = await probe('GET');
      }
      if (res.body) {
        await res.body.cancel().catch(() => {});
      }
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc || hop === 3) return 'ok';
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      return res.status >= 400 ? 'broken' : 'ok';
    } catch {
      return 'broken';
    }
  }
  return 'ok';
}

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

  for (const match of html.matchAll(tokenRegex)) {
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
  faviconCache = new FaviconCacheService(storage, {
    maxDiskBytes: config.maxFaviconCacheMb * 1024 * 1024,
    maxDiskHosts: config.maxFaviconCacheHosts,
  }),
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, config);

  const checkLinksLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 2,
    keyGenerator: (req) => (req as AuthenticatedRequest).user?.id ?? 'anon',
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Broken link checker rate limit reached (max 2 runs per 15 minutes)' },
  });

  const outboundProxyLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 30,
    keyGenerator: (req) => (req as AuthenticatedRequest).user?.id ?? 'anon',
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many external metadata/icon requests, please slow down' },
  });

  // GET /api/favicon?domain=example.com — global host-keyed cache shared across all users
  router.get('/favicon', async (req: AuthenticatedRequest, res: Response) => {
    const domain = String(req.query.domain ?? '')
      .trim()
      .toLowerCase();
    if (!DOMAIN_REGEX.test(domain)) {
      res.status(400).json({ error: 'Invalid domain' });
      return;
    }

    try {
      const result = await faviconCache.getFavicon(domain);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (result.status === 'miss') {
        const label = String(req.query.label ?? '').slice(0, 4);
        const { svg, etag } = buildMonogramSvg(domain, label);
        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', 'public, max-age=604800');
        if (req.get('If-None-Match') === etag) {
          res.status(304).end();
          return;
        }
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.send(svg);
        return;
      }

      res.setHeader('ETag', result.etag);
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      if (req.get('If-None-Match') === result.etag) {
        res.status(304).end();
        return;
      }

      res.setHeader('Content-Type', result.mime);
      res.send(result.buffer);
    } catch (err) {
      if (err instanceof SsrfError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(404).end();
    }
  });

  // GET /api/docs — public list of allow-listed Markdown documentation pages
  router.get('/docs', (_req, res: Response) => {
    res.json({
      pages: ALLOWED_DOC_PAGES.map(({ slug, title, description }) => ({
        slug,
        title,
        description,
      })),
    });
  });

  // GET /api/docs/:slug — public read-only Markdown content with optional ?lang=<code> fallback
  router.get('/docs/:slug', async (req, res: Response) => {
    const slug = String(req.params.slug ?? '')
      .trim()
      .toLowerCase();
    const lang = parseQueryLang(req.query.lang);
    const entry = ALLOWED_DOC_PAGES.find((p) => p.slug === slug);
    if (!entry) {
      res.status(404).json({ error: 'Documentation page not found' });
      return;
    }
    const candidates =
      lang !== 'en'
        ? [path.join(DOCS_DIR, lang, entry.file), path.join(DOCS_DIR, entry.file)]
        : [path.join(DOCS_DIR, entry.file)];
    for (const filePath of candidates) {
      try {
        const content = await fs.readFile(filePath, 'utf-8');
        res.json({ slug: entry.slug, title: entry.title, lang, content });
        return;
      } catch {
        // Fallback to English canonical doc
      }
    }
    res.status(404).json({ error: 'Documentation file unavailable' });
  });

  // GET /api/legal — lists optional self-hosted legal pages under <DATA_DIR>/legal/ (supports ?lang=)
  router.get('/legal', async (req, res: Response) => {
    const lang = parseQueryLang(req.query.lang);
    const available: { slug: string; title: string }[] = [];
    for (const entry of ALLOWED_LEGAL_PAGES) {
      const found = await resolveLegalFile(storage, entry.fileBase, lang);
      if (found) {
        available.push({ slug: entry.slug, title: entry.titles[lang] });
      }
    }
    res.json({ pages: available });
  });

  // GET /api/legal/:slug — serves an allow-listed optional legal Markdown file (supports ?lang= fallback)
  router.get('/legal/:slug', async (req, res: Response) => {
    const slug = String(req.params.slug ?? '')
      .trim()
      .toLowerCase();
    const lang = parseQueryLang(req.query.lang);
    const entry = ALLOWED_LEGAL_PAGES.find((p) => p.slug === slug);
    if (!entry) {
      res.status(404).json({ error: 'Legal page not found' });
      return;
    }
    const found = await resolveLegalFile(storage, entry.fileBase, lang);
    if (!found) {
      res.status(404).json({ error: 'Legal page not configured' });
      return;
    }
    try {
      const content = await fs.readFile(found, 'utf-8');
      res.json({ slug: entry.slug, title: entry.titles[lang], lang, content });
    } catch {
      res.status(404).json({ error: 'Legal page not configured' });
    }
  });

  router.use(requireAuth);

  // POST /api/favicon/refresh — clears global favicon cache on demand (admin only)
  router.post('/favicon/refresh', async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Admin privileges required to refresh the global icon cache' });
      return;
    }
    const result = await faviconCache.clearCache();
    res.json(result);
  });

  // POST /api/user-icons/upload — per-user custom icon upload (re-encoded to clean 64x64 PNG)
  router.post('/user-icons/upload', async (req: AuthenticatedRequest, res: Response) => {
    if (!config.allowIconUploads && req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Custom icon uploads are disabled on this server' });
      return;
    }

    const parsed = uploadIconSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid icon upload payload' });
      return;
    }

    const stripped = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/i, '');
    const rawBuffer = Buffer.from(stripped, 'base64');
    if (rawBuffer.length === 0 || rawBuffer.length > MAX_UPLOAD_ICON_BYTES) {
      res.status(400).json({ error: 'Icon file must be between 1 byte and 512 KB' });
      return;
    }

    const detectedMime = detectImageContentType(rawBuffer);
    if (!detectedMime) {
      res
        .status(400)
        .json({ error: 'Unsupported icon format (allowed: PNG, ICO, GIF, JPEG, WebP)' });
      return;
    }

    const sanitized = await sanitizeUploadedIcon(rawBuffer, detectedMime);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid or corrupted image file' });
      return;
    }

    const userId = getAuthUser(req).id;
    const iconId = crypto.randomUUID();
    const saved = await storage.withLock(`user:${userId}`, async () => {
      const existingCount = await storage.countUserIcons(userId);
      if (existingCount >= MAX_USER_UPLOADED_ICONS) {
        return false;
      }
      await storage.writeUserIcon(userId, iconId, sanitized.buffer, sanitized.mime);
      return true;
    });
    if (!saved) {
      res
        .status(400)
        .json({ error: `Uploaded icon limit reached (${MAX_USER_UPLOADED_ICONS} max per user)` });
      return;
    }
    res.status(201).json({ iconId, mime: sanitized.mime });
  });

  // GET /api/user-icons/proxy?url=... — per-user alternative icon URL (bypasses global host cache)
  router.get(
    '/user-icons/proxy',
    outboundProxyLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      if (!config.allowIconUrlProxy && req.user?.role !== 'admin') {
        res.status(403).json({ error: 'Custom icon URL proxy is disabled on this server' });
        return;
      }

      const rawUrl = String(req.query.url ?? '').trim();
      if (!isSafeHttpUrl(rawUrl)) {
        res.status(400).json({ error: 'Invalid http(s) icon URL' });
        return;
      }

      try {
        const { buffer } = await safeFetchBytes(rawUrl, {
          maxBytes: MAX_UPLOAD_ICON_BYTES,
          timeoutMs: 3000,
        });
        const mime = detectImageContentType(buffer);
        if (!mime) {
          res.status(400).json({ error: 'URL did not return a supported image format' });
          return;
        }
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
    },
  );

  // GET /api/user-icons/:iconId — serves a user's own uploaded icon only
  router.get('/user-icons/:iconId', async (req: AuthenticatedRequest, res: Response) => {
    const iconId = String(req.params.iconId ?? '');
    if (!UUID_REGEX.test(iconId)) {
      res.status(400).json({ error: 'Invalid icon ID' });
      return;
    }
    const icon = await storage.readUserIcon(getAuthUser(req).id, iconId);
    if (!icon) {
      res.status(404).json({ error: 'Icon not found' });
      return;
    }
    res.setHeader('Content-Type', icon.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
    res.send(icon.buffer);
  });

  // POST /api/tools/check-links — SSRF-safe broken link scanner (skips private/LAN/VPN hosts)
  router.post(
    '/tools/check-links',
    checkLinksLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      const parsed = checkLinksSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Provide between 1 and 150 URLs to check' });
        return;
      }

      const uniqueUrls = Array.from(new Set(parsed.data.urls));
      const brokenUrls: string[] = [];
      let checkedCount = 0;
      let skippedCount = 0;

      const CONCURRENCY = 6;
      for (let i = 0; i < uniqueUrls.length; i += CONCURRENCY) {
        const batch = uniqueUrls.slice(i, i + CONCURRENCY);
        const results = await Promise.all(
          batch.map(async (u) => ({ url: u, status: await checkSinglePublicUrl(u) })),
        );
        for (const r of results) {
          if (r.status === 'skipped') {
            skippedCount += 1;
          } else {
            checkedCount += 1;
            if (r.status === 'broken') brokenUrls.push(r.url);
          }
        }
      }

      res.json({ brokenUrls, checkedCount, skippedCount });
    },
  );

  // GET /api/metadata?url=https://example.com
  router.get(
    '/metadata',
    outboundProxyLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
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
    },
  );

  // GET /api/export/static-html — self-contained offline start page HTML for one board or all boards
  router.get('/export/static-html', async (req: AuthenticatedRequest, res: Response) => {
    const userId = getAuthUser(req).id;
    const result = await storage.readWorkspace(userId);
    if (!result) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }

    const rawBoardId = String(req.query.boardId ?? 'all').trim();
    const boardId = rawBoardId === 'all' || UUID_REGEX.test(rawBoardId) ? rawBoardId : 'all';
    const rawTheme = String(req.query.theme ?? result.workspace.config.theme).toLowerCase();
    const theme: 'light' | 'dark' | 'system' =
      rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system'
        ? rawTheme
        : result.workspace.config.theme;

    const parseBool = (val: unknown, fallback: boolean): boolean => {
      if (val === undefined) return fallback;
      const s = String(val).toLowerCase();
      if (s === 'true' || s === '1') return true;
      if (s === 'false' || s === '0') return false;
      return fallback;
    };

    const { html, filename } = await generateStaticHtmlExport(result.workspace, storage, userId, {
      boardId,
      theme,
      includeQuickLinks: parseBool(req.query.quickLinks, true),
      includeSearch: parseBool(req.query.search, true),
      embedIcons: parseBool(req.query.embedIcons, true),
      openInNewTab: parseBool(req.query.newTab, result.workspace.config.openLinksInNewTab),
    });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(html);
  });

  // GET /api/export?format=json|html
  router.get('/export', async (req: AuthenticatedRequest, res: Response) => {
    const format = String(req.query.format ?? 'json').toLowerCase();
    const userId = getAuthUser(req).id;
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

    const userId = getAuthUser(req).id;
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
      const [current, existingLists] = await Promise.all([
        storage.readUserConfig(userId),
        storage.readAllLists(userId),
      ]);
      if (!current) return null;

      const nextBoards: Board[] = [...current.boards];
      let existingListCount = Object.keys(existingLists).length;
      let existingBookmarkCount = Object.values(existingLists).reduce(
        (sum, l) => sum + l.items.length,
        0,
      );
      let addedBoards = 0;
      let addedLists = 0;
      let addedBookmarks = 0;
      let lastCreatedBoardId = current.activeBoardId;

      const createAsNewBoards =
        importedBoards.length > 1 ||
        (importedBoards.length === 1 && importedBoards[0].title !== 'Imported');

      for (const boardGroup of importedBoards) {
        if (existingListCount >= config.maxListsPerUser) break;
        if (existingBookmarkCount >= config.maxBookmarksPerUser) break;

        if (createAsNewBoards && nextBoards.length < config.maxBoardsPerUser) {
          const columns: string[][] = Array.from({ length: current.columnCount }, () => []);
          let colCursor = 0;
          for (const group of boardGroup.lists.slice(0, config.maxListsPerUser)) {
            if (existingListCount >= config.maxListsPerUser) break;
            const remainingBookmarks = config.maxBookmarksPerUser - existingBookmarkCount;
            if (remainingBookmarks <= 0) break;
            const items = group.items.slice(0, Math.min(500, remainingBookmarks));
            if (items.length === 0) continue;

            const list: BookmarkList = {
              id: crypto.randomUUID(),
              title: group.title,
              color:
                group.color && /^#[0-9a-fA-F]{6}$/.test(group.color)
                  ? group.color
                  : IMPORT_COLORS[addedLists % IMPORT_COLORS.length],
              icon: { type: 'auto', value: '' },
              collapsed: false,
              items,
            };
            await storage.writeList(userId, list);
            columns[colCursor % columns.length].push(list.id);
            colCursor += 1;
            existingListCount += 1;
            existingBookmarkCount += items.length;
            addedLists += 1;
            addedBookmarks += items.length;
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
          for (const group of boardGroup.lists.slice(0, config.maxListsPerUser)) {
            if (existingListCount >= config.maxListsPerUser) break;
            const remainingBookmarks = config.maxBookmarksPerUser - existingBookmarkCount;
            if (remainingBookmarks <= 0) break;
            const items = group.items.slice(0, Math.min(500, remainingBookmarks));
            if (items.length === 0) continue;

            const list: BookmarkList = {
              id: crypto.randomUUID(),
              title: group.title,
              color:
                group.color && /^#[0-9a-fA-F]{6}$/.test(group.color)
                  ? group.color
                  : IMPORT_COLORS[addedLists % IMPORT_COLORS.length],
              icon: { type: 'auto', value: '' },
              collapsed: false,
              items,
            };
            await storage.writeList(userId, list);
            nextColumns[addedLists % nextColumns.length].push(list.id);
            existingListCount += 1;
            existingBookmarkCount += items.length;
            addedLists += 1;
            addedBookmarks += items.length;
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
