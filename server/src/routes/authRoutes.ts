import { passwordSchema, UUID_REGEX, usernameSchema } from '@sbm/shared';
import { type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AuthError, type AuthService } from '../auth/authService.js';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  createRequireAuth,
  getAuthUser,
  getSessionCookieName,
  issueCsrfToken,
  setSessionCookie,
} from '../auth/middleware.js';
import type { AppConfig } from '../config.js';
import { logger } from '../logger.js';
import { PowService } from '../security/pow.js';

const powSolutionSchema = z.object({
  challenge: z.string().min(16).max(128),
  salt: z.string().min(16).max(128),
  difficulty: z.number().int().min(1).max(6),
  issuedAt: z.number().int().positive(),
  expiresAt: z.number().int().positive(),
  signature: z.string().min(32).max(128),
  nonce: z.number().int().min(0).max(50_000_000),
});

const authBodySchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  inviteCode: z.string().trim().max(128).optional(),
  website: z.string().max(256).optional(),
  pow: powSolutionSchema.optional(),
});

const loginBodySchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

const blockUserBodySchema = z.object({
  blocked: z.boolean(),
});

const pruneUsersBodySchema = z.object({
  inactiveDays: z.number().int().min(1).max(3650),
});

export function createAuthRouter(authService: AuthService, config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, config);
  const powService = new PowService(config.sessionSecret);

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts, please try again later' },
  });

  const registerIpLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many accounts created from this IP, please try again later' },
  });

  const registerGlobalLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 30,
    keyGenerator: () => 'global-register',
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Registration rate limit reached, please try again later' },
  });

  router.get('/csrf', (_req, res: Response) => {
    const csrfToken = issueCsrfToken(res, config);
    res.json({ csrfToken });
  });

  router.get('/config', async (_req, res: Response) => {
    const authConfig = await authService.getAuthConfig();
    res.json(authConfig);
  });

  router.get('/pow', authRateLimiter, (_req, res: Response) => {
    const challenge = powService.createChallenge(config.powDifficulty);
    res.json(challenge);
  });

  router.post('/bootstrap-invite', authRateLimiter, async (_req, res: Response) => {
    try {
      const result = await authService.createBootstrapInvite();
      logger.info('Initial bootstrap invite generated', { inviteId: result.invite.id });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof AuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post(
    '/register',
    authRateLimiter,
    registerIpLimiter,
    registerGlobalLimiter,
    async (req, res: Response) => {
      const parsed = authBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
        return;
      }

      // Honeypot check: bots fill hidden fields; humans leave them blank
      if (parsed.data.website && parsed.data.website.trim().length > 0) {
        logger.warn('Registration rejected by honeypot');
        res.status(400).json({ error: 'Registration rejected' });
        return;
      }

      // Self-hosted SHA-256 Proof-of-Work + minimum form-fill time check
      if (config.requirePowOnRegister) {
        if (!parsed.data.pow) {
          res.status(400).json({ error: 'Bot verification challenge is required' });
          return;
        }
        const verified = powService.verifySolution(parsed.data.pow, config.powDifficulty, {
          minFillMs: config.nodeEnv === 'test' ? 0 : 1500,
        });
        if (!verified.ok) {
          res.status(400).json({ error: verified.reason });
          return;
        }
      }

      try {
        const { user, token } = await authService.register(
          parsed.data.username,
          parsed.data.password,
          parsed.data.inviteCode,
        );
        setSessionCookie(res, config, token);
        issueCsrfToken(res, config);
        logger.info('User registered', { userId: user.id, role: user.role });
        res.status(201).json({ user });
      } catch (err) {
        if (err instanceof AuthError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        throw err;
      }
    },
  );

  router.post('/login', authRateLimiter, async (req, res: Response) => {
    const parsed = loginBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username and password are required' });
      return;
    }

    try {
      const { user, token } = await authService.login(parsed.data.username, parsed.data.password);
      setSessionCookie(res, config, token);
      issueCsrfToken(res, config);
      logger.info('User logged in', { userId: user.id });
      res.json({ user });
    } catch (err) {
      if (err instanceof AuthError) {
        logger.warn('Failed login attempt', { username: parsed.data.username });
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  });

  router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.user) {
      await authService.invalidateAllUserSessions(req.user.id);
      logger.info('User logged out (all sessions invalidated)', { userId: req.user.id });
    }
    clearSessionCookie(res, config);
    res.json({ ok: true });
  });

  router.get('/session', async (req: AuthenticatedRequest, res: Response) => {
    const token = req.cookies?.[getSessionCookieName(config)];
    if (typeof token !== 'string' || !token) {
      res.json({ authenticated: false, user: null });
      return;
    }
    const user = await authService.validateSession(token);
    if (!user) {
      clearSessionCookie(res, config);
      res.json({ authenticated: false, user: null });
      return;
    }
    const isAdmin = user.role === 'admin';
    res.json({
      authenticated: true,
      user,
      features: {
        allowIconUploads: config.allowIconUploads || isAdmin,
        allowIconUrlProxy: config.allowIconUrlProxy || isAdmin,
      },
    });
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const isAdmin = req.user?.role === 'admin';
    res.json({
      user: req.user,
      features: {
        allowIconUploads: config.allowIconUploads || isAdmin,
        allowIconUrlProxy: config.allowIconUrlProxy || isAdmin,
      },
    });
  });

  // Invite management for registered users
  router.get('/invites', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const invites = await authService.listInvites(getAuthUser(req));
    res.json({ invites });
  });

  router.post('/invites', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const result = await authService.createInvite(getAuthUser(req));
    logger.info('Invite code created', {
      inviteId: result.invite.id,
      createdBy: getAuthUser(req).id,
    });
    res.status(201).json(result);
  });

  router.delete(
    '/invites/:inviteId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const inviteId = String(req.params.inviteId ?? '');
      if (!UUID_REGEX.test(inviteId)) {
        res.status(400).json({ error: 'Invalid invite ID' });
        return;
      }
      const revoked = await authService.revokeInvite(getAuthUser(req), inviteId);
      if (!revoked) {
        res.status(404).json({ error: 'Invite not found' });
        return;
      }
      res.json({ ok: true });
    },
  );

  // Admin-only user management endpoints
  router.get('/admin/users', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Admin privileges required' });
      return;
    }
    const users = await authService.listUsers();
    res.json({ users });
  });

  router.patch(
    '/admin/users/:userId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (req.user?.role !== 'admin') {
        res.status(403).json({ error: 'Admin privileges required' });
        return;
      }
      const userId = String(req.params.userId ?? '');
      if (!UUID_REGEX.test(userId)) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      const parsed = blockUserBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid request body' });
        return;
      }
      try {
        const user = await authService.setUserBlocked(req.user.id, userId, parsed.data.blocked);
        logger.info('Admin updated user block status', {
          adminId: req.user.id,
          targetUserId: userId,
          blocked: parsed.data.blocked,
        });
        res.json({ user });
      } catch (err) {
        if (err instanceof AuthError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        throw err;
      }
    },
  );

  router.delete(
    '/admin/users/:userId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (req.user?.role !== 'admin') {
        res.status(403).json({ error: 'Admin privileges required' });
        return;
      }
      const userId = String(req.params.userId ?? '');
      if (!UUID_REGEX.test(userId)) {
        res.status(400).json({ error: 'Invalid user ID' });
        return;
      }
      try {
        await authService.deleteUser(req.user.id, userId);
        logger.info('Admin deleted user', { adminId: req.user.id, targetUserId: userId });
        res.json({ ok: true });
      } catch (err) {
        if (err instanceof AuthError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        throw err;
      }
    },
  );

  router.post(
    '/admin/users/prune',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      if (req.user?.role !== 'admin') {
        res.status(403).json({ error: 'Admin privileges required' });
        return;
      }
      const parsed = pruneUsersBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Inactive days must be between 1 and 3650' });
        return;
      }
      const result = await authService.pruneDormantUsers(req.user.id, parsed.data.inactiveDays);
      logger.info('Admin pruned dormant users', {
        adminId: req.user.id,
        inactiveDays: parsed.data.inactiveDays,
        removedCount: result.removedCount,
      });
      res.json(result);
    },
  );

  return router;
}
