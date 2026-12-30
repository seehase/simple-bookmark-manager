import fs from 'node:fs';
import path from 'node:path';
import type { HealthResponse } from '@sbm/shared';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { AuthService } from './auth/authService.js';
import { createCsrfMiddleware } from './auth/middleware.js';
import type { AppConfig } from './config.js';
import { logger } from './logger.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createToolsRouter } from './routes/toolsRoutes.js';
import { createWorkspaceRouter } from './routes/workspaceRoutes.js';
import { QuotaExceededError, UserStorageService } from './storage/userStorage.js';

export interface CreateAppResult {
  app: Express;
  storage: UserStorageService;
  authService: AuthService;
}

const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'POST', 'PATCH', 'DELETE']);

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildRobotsTxt(config: AppConfig): string {
  if (!config.allowSearchIndexing) {
    return 'User-agent: *\nDisallow: /\n';
  }
  const lines = ['User-agent: *', 'Allow: /', 'Disallow: /api/'];
  if (config.publicUrl) {
    lines.push(`Sitemap: ${config.publicUrl}/sitemap.xml`);
  }
  return `${lines.join('\n')}\n`;
}

function buildSitemapXml(publicUrl: string): string {
  const loc = escapeHtmlAttr(`${publicUrl}/`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${loc}</loc>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
}

function buildLlmsTxt(config: AppConfig): string {
  const lines = [
    '# SBM — Simple Bookmark Manager',
    '',
    '> Self-hosted, open-source (MIT) visual bookmark manager and start page with multi-board drag-and-drop, instant cross-board search, browser import/export, and offline single-file HTML export.',
    '',
    'SBM organizes bookmarks into multi-board, column-stacked lists with quick links, cached favicons, broken link detection, Trash with drag-to-restore, and per-user JSON storage via Docker.',
    '',
    '## Key Resources',
    '',
  ];

  if (config.publicUrl) {
    lines.push(
      `- [Home & Interactive Demo](${config.publicUrl}/): Live landing page and interactive demo workspace`,
    );
    lines.push(`- [Sitemap](${config.publicUrl}/sitemap.xml): XML sitemap of public pages`);
  }

  lines.push(
    '- [GitHub Repository](https://github.com/seehase/simple-bookmark-manager): Source code, Docker Compose setup, and releases',
    '- [User Guide](https://github.com/seehase/simple-bookmark-manager/blob/main/docs/user-guide.md): Boards, lists, drag-and-drop, Trash, search, and offline HTML export',
    '- [vServer Deployment Guide](https://github.com/seehase/simple-bookmark-manager/blob/main/docs/vserver-deployment.md): Self-hosting with Docker, GHCR, HTTPS reverse proxy, and SEO configuration',
    '- [Architecture](https://github.com/seehase/simple-bookmark-manager/blob/main/docs/architecture.md): Storage model, security boundaries, and API overview',
    '',
  );

  return lines.join('\n');
}

function injectSeoMeta(rawHtml: string, config: AppConfig): string {
  const tags: string[] = [];

  if (!config.allowSearchIndexing) {
    tags.push('    <meta name="robots" content="noindex, nofollow" />');
  } else if (config.publicUrl) {
    const pageUrl = `${config.publicUrl}/`;
    const imageUrl = `${config.publicUrl}/example.png`;
    const safePageUrl = escapeHtmlAttr(pageUrl);
    const safeImageUrl = escapeHtmlAttr(imageUrl);
    const ldJson = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'SBM — Simple Bookmark Manager',
      applicationCategory: 'ProductivityApplication',
      operatingSystem: 'Web',
      url: pageUrl,
      image: imageUrl,
      description:
        'Self-hosted visual bookmark manager with multi-board drag-and-drop, instant cross-board search, browser import/export, and offline HTML start page.',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    }).replace(/</g, '\\u003c');

    tags.push(`    <link rel="canonical" href="${safePageUrl}" />`);
    tags.push(`    <meta property="og:url" content="${safePageUrl}" />`);
    tags.push(`    <meta property="og:image" content="${safeImageUrl}" />`);
    tags.push(`    <meta name="twitter:image" content="${safeImageUrl}" />`);
    tags.push(`    <script type="application/ld+json">${ldJson}</script>`);
  }

  if (tags.length === 0) return rawHtml;
  const block = `${tags.join('\n')}\n`;
  const idx = rawHtml.indexOf('</head>');
  if (idx === -1) return rawHtml;
  return `${rawHtml.slice(0, idx)}${block}${rawHtml.slice(idx)}`;
}

export async function createApp(config: AppConfig): Promise<CreateAppResult> {
  const storage = new UserStorageService(config.dataDir, {
    maxUserStorageBytes: config.maxUserStorageMb * 1024 * 1024,
    maxDataVolumeBytes: config.maxDataVolumeGb * 1024 * 1024 * 1024,
  });
  await storage.init();
  const authService = new AuthService(storage, config);

  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy !== false) {
    app.set('trust proxy', config.trustProxy);
  }

  // Strict HTTP method allow-list (blocks TRACE, TRACK, PUT, etc.)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!ALLOWED_METHODS.has(req.method)) {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    next();
  });

  // Security headers & strict CSP
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // Disable unused browser features
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Strict CORS (single trusted origin, never wildcard with credentials)
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'If-None-Match'],
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  // Dedicated generous rate limit for global cached favicons (boards can have 100s of links)
  const faviconLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 10000 : 3000,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/favicon', faviconLimiter);

  // Global API rate limit (excludes /api/favicon which has its own limiter)
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 10000 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/favicon',
    message: { error: 'Too many requests, please try again later' },
  });
  app.use('/api', apiLimiter);

  // Prevent browser caching of authenticated API responses
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Health endpoint (public, read-only)
  app.get('/api/health', (_req: Request, res: Response) => {
    const payload: HealthResponse = {
      status: 'ok',
      version: config.version,
    };
    res.json(payload);
  });

  // CSRF validation on all state-changing API routes
  app.use('/api', createCsrfMiddleware(config));

  // Auth routes
  app.use('/api/auth', createAuthRouter(authService, config));

  // Tools (includes global /api/favicon cache) & Workspace routes
  app.use('/api', createToolsRouter(storage, authService, config));
  app.use('/api', createWorkspaceRouter(storage, authService, config));

  // Unknown API route handler
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Dynamic SEO endpoints (host-agnostic via PUBLIC_URL / ALLOW_SEARCH_INDEXING)
  app.get('/robots.txt', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(config));
  });

  app.get('/sitemap.xml', (_req: Request, res: Response) => {
    if (!config.allowSearchIndexing || !config.publicUrl) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapXml(config.publicUrl));
  });

  app.get('/llms.txt', (_req: Request, res: Response) => {
    if (!config.allowSearchIndexing) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildLlmsTxt(config));
  });

  // Never serve SPA HTML fallback for unknown .well-known probes
  app.get('/.well-known/{*path}', (_req: Request, res: Response) => {
    res.status(404).end();
  });

  // Serve built React SPA when dist exists
  if (fs.existsSync(config.clientDistDir)) {
    const indexPath = path.join(config.clientDistDir, 'index.html');
    const renderedIndexHtml = fs.existsSync(indexPath)
      ? injectSeoMeta(fs.readFileSync(indexPath, 'utf-8'), config)
      : null;

    app.use(
      express.static(config.clientDistDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith(`${path.sep}index.html`)) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (/\.(webp|png|svg|ico|jpg|jpeg|avif)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=2592000');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      }),
    );
    app.get('/assets/{*path}', (_req: Request, res: Response) => {
      res.status(404).end();
    });
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      if (renderedIndexHtml !== null) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(renderedIndexHtml);
        return;
      }
      res.sendFile(indexPath);
    });
  }

  // Generic error handler (never expose stack traces to clients)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof QuotaExceededError) {
      res.status(413).json({ error: err.message });
      return;
    }
    logger.error('Unhandled request error', {
      message: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'Internal server error' });
  });

  return { app, storage, authService };
}
