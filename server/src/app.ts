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

  // Serve built React SPA when dist exists
  if (fs.existsSync(config.clientDistDir)) {
    app.use(
      express.static(config.clientDistDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith(`${path.sep}index.html`)) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('/assets/{*path}', (_req: Request, res: Response) => {
      res.status(404).end();
    });
    app.get('/{*path}', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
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
