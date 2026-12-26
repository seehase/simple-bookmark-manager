import { Router, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { UUID_REGEX, passwordSchema, usernameSchema } from '@sbm/shared';
import type { AppConfig } from '../config.js';
import { logger } from '../logger.js';
import { AuthError, type AuthService } from '../auth/authService.js';
import {
  clearSessionCookie,
  createRequireAuth,
  issueCsrfToken,
  setSessionCookie,
  type AuthenticatedRequest,
} from '../auth/middleware.js';

const authBodySchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  inviteCode: z.string().trim().max(128).optional(),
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

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.nodeEnv === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts, please try again later' },
  });

  router.get('/csrf', (_req, res: Response) => {
    const csrfToken = issueCsrfToken(res, config);
    res.json({ csrfToken });
  });

  router.get('/config', async (_req, res: Response) => {
    const authConfig = await authService.getAuthConfig();
    res.json(authConfig);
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

  router.post('/register', authRateLimiter, async (req, res: Response) => {
    const parsed = authBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      return;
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
  });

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

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // Invite management for registered users
  router.get('/invites', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const invites = await authService.listInvites(req.user!);
    res.json({ invites });
  });

  router.post('/invites', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const result = await authService.createInvite(req.user!);
    logger.info('Invite code created', {
      inviteId: result.invite.id,
      createdBy: req.user!.id,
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
      const revoked = await authService.revokeInvite(req.user!, inviteId);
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
