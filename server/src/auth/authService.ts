import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { UserPublic } from '@sbm/shared';
import type { AppConfig } from '../config.js';
import type { StoredSession, StoredUser, UserStorageService } from '../storage/userStorage.js';

// TODO(security): Add optional OIDC/OAuth2 provider support (e.g. Authelia/Authentik) in a future release.
// TODO(security): Add optional TOTP-based MFA to strengthen account authentication.
// TODO(security): Consider adding leaked-password detection (e.g. HIBP k-anonymity) on signup/password change.

const IDLE_TIMEOUT_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const ABSOLUTE_TIMEOUT_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
// Dummy Argon2id hash used to equalize login timing when username is not found.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$c2JtLWR1bW15LXNhbHQxMjM$1u6xM+1A4x5uV6eQ1x1s1w1y1z1A1B1C1D1E1F1G1H1';

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toPublicUser(user: StoredUser): UserPublic {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export class AuthService {
  constructor(
    private readonly storage: UserStorageService,
    private readonly config: AppConfig,
  ) {}

  async register(username: string, password: string): Promise<{ user: UserPublic; token: string }> {
    const normalized = username.trim().toLowerCase();

    const createdUser = await this.storage.withLock('global:users', async () => {
      const users = await this.storage.readUsers();

      if (this.config.allowRegistration === 'false') {
        throw new AuthError('Registration is disabled', 403);
      }
      if (this.config.allowRegistration === 'first-only' && users.length > 0) {
        throw new AuthError('Registration is disabled', 403);
      }

      if (users.some((u) => u.username.toLowerCase() === normalized)) {
        throw new AuthError('Username is already taken', 409);
      }

      const passwordHash = await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
      });

      const newUser: StoredUser = {
        id: crypto.randomUUID(),
        username: username.trim(),
        passwordHash,
        role: users.length === 0 ? 'admin' : 'user',
        createdAt: new Date().toISOString(),
      };

      users.push(newUser);
      await this.storage.writeUsers(users);
      return newUser;
    });

    await this.storage.withLock(`user:${createdUser.id}`, async () => {
      await this.storage.seedStarterWorkspace(createdUser.id);
    });

    const token = await this.createSession(createdUser.id);
    return { user: toPublicUser(createdUser), token };
  }

  async login(username: string, password: string): Promise<{ user: UserPublic; token: string }> {
    const normalized = username.trim().toLowerCase();
    const users = await this.storage.readUsers();
    const user = users.find((u) => u.username.toLowerCase() === normalized);

    if (!user) {
      await argon2.verify(DUMMY_PASSWORD_HASH, password).catch(() => false);
      throw new AuthError('Invalid username or password', 401);
    }

    const valid = await argon2.verify(user.passwordHash, password);
    if (!valid) {
      throw new AuthError('Invalid username or password', 401);
    }

    const token = await this.createSession(user.id);
    return { user: toPublicUser(user), token };
  }

  async createSession(userId: string): Promise<string> {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const session: StoredSession = {
      tokenHash: hashToken(token),
      userId,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: now + ABSOLUTE_TIMEOUT_MS,
    };

    await this.storage.withLock('global:sessions', async () => {
      const existing = await this.storage.readSessions();
      const active = existing.filter(
        (s) => s.expiresAt > now && now - s.lastSeenAt < IDLE_TIMEOUT_MS,
      );
      active.push(session);
      await this.storage.writeSessions(active);
    });

    return token;
  }

  async validateSession(token: string): Promise<UserPublic | null> {
    if (!token || token.length < 32) return null;
    const tokenHash = hashToken(token);
    const now = Date.now();

    const matchedUserId = await this.storage.withLock('global:sessions', async () => {
      const sessions = await this.storage.readSessions();
      const idx = sessions.findIndex((s) => s.tokenHash === tokenHash);
      if (idx === -1) return null;

      const session = sessions[idx];
      if (session.expiresAt <= now || now - session.lastSeenAt >= IDLE_TIMEOUT_MS) {
        sessions.splice(idx, 1);
        await this.storage.writeSessions(sessions);
        return null;
      }

      if (now - session.lastSeenAt > 5 * 60 * 1000) {
        session.lastSeenAt = now;
        await this.storage.writeSessions(sessions);
      }
      return session.userId;
    });

    if (!matchedUserId) return null;
    const users = await this.storage.readUsers();
    const user = users.find((u) => u.id === matchedUserId);
    return user ? toPublicUser(user) : null;
  }

  async invalidateAllUserSessions(userId: string): Promise<void> {
    await this.storage.withLock('global:sessions', async () => {
      const sessions = await this.storage.readSessions();
      const remaining = sessions.filter((s) => s.userId !== userId);
      await this.storage.writeSessions(remaining);
    });
  }

  async invalidateSession(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    await this.storage.withLock('global:sessions', async () => {
      const sessions = await this.storage.readSessions();
      const remaining = sessions.filter((s) => s.tokenHash !== tokenHash);
      await this.storage.writeSessions(remaining);
    });
  }
}
