import crypto from 'node:crypto';
import type { UserPublic } from '@sbm/shared';
import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config.js';
import type { AuthService } from './authService.js';

export interface AuthenticatedRequest extends Request {
  user?: UserPublic;
  sessionToken?: string;
}

export function getAuthUser(req: AuthenticatedRequest): UserPublic {
  if (!req.user) {
    throw new Error('Authenticated user missing on request');
  }
  return req.user;
}

export function getSessionCookieName(config: AppConfig): string {
  return config.cookieSecure ? '__Host-sid' : 'sbm_sid';
}

export function getCsrfCookieName(config: AppConfig): string {
  return config.cookieSecure ? '__Host-csrf' : 'sbm_csrf';
}

export function setSessionCookie(res: Response, config: AppConfig, token: string): void {
  res.cookie(getSessionCookieName(config), token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, config: AppConfig): void {
  res.clearCookie(getSessionCookieName(config), {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
}

export function issueCsrfToken(res: Response, config: AppConfig): string {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(getCsrfCookieName(config), token, {
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  });
  return token;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function createCsrfMiddleware(config: AppConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const cookieName = getCsrfCookieName(config);
    const cookieToken = req.cookies?.[cookieName];
    const headerToken = req.get('X-CSRF-Token');

    if (
      typeof cookieToken !== 'string' ||
      typeof headerToken !== 'string' ||
      cookieToken.length < 32 ||
      !timingSafeEqualStr(cookieToken, headerToken)
    ) {
      res.status(403).json({ error: 'Invalid or missing CSRF token' });
      return;
    }

    next();
  };
}

export function createRequireAuth(authService: AuthService, config: AppConfig) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const cookieName = getSessionCookieName(config);
    const token = req.cookies?.[cookieName];
    if (typeof token !== 'string' || !token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const user = await authService.validateSession(token);
    if (!user) {
      clearSessionCookie(res, config);
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }

    req.user = user;
    req.sessionToken = token;
    next();
  };
}
