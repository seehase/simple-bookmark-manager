import crypto from 'node:crypto';
import argon2 from 'argon2';
import type { AuthConfigResponse, InviteSummary, UserPublic } from '@sbm/shared';
import type { AppConfig } from '../config.js';
import type {
  StoredInvite,
  StoredSession,
  StoredUser,
  UserStorageService,
} from '../storage/userStorage.js';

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
    blocked: Boolean(user.blocked),
    lastActiveAt: user.lastActiveAt ?? user.createdAt,
  };
}

function generateInviteCode(): string {
  // 24 bytes of CSPRNG -> 32-char URL-safe base64url invite code
  return crypto.randomBytes(24).toString('base64url');
}

function toInviteSummary(inv: StoredInvite, now: number): InviteSummary {
  let status: InviteSummary['status'] = 'active';
  if (inv.usedAt) {
    status = 'used';
  } else if (inv.expiresAt <= now) {
    status = 'expired';
  }
  return {
    id: inv.id,
    codePreview: inv.codePreview,
    createdBy: inv.createdBy,
    createdAt: inv.createdAt,
    expiresAt: new Date(inv.expiresAt).toISOString(),
    status,
    usedBy: inv.usedBy,
    usedAt: inv.usedAt,
  };
}

export class AuthService {
  constructor(
    private readonly storage: UserStorageService,
    private readonly config: AppConfig,
  ) {}

  async getAuthConfig(): Promise<AuthConfigResponse> {
    const [users, invites] = await Promise.all([
      this.storage.readUsers(),
      this.storage.readInvites(),
    ]);
    const now = Date.now();
    const needsBootstrap = users.length === 0;
    const bootstrapInviteIssued =
      needsBootstrap && invites.some((i) => i.isBootstrap && !i.usedAt && i.expiresAt > now);

    return {
      registrationMode: this.config.registrationMode,
      needsBootstrap,
      bootstrapInviteIssued,
      inviteExpiryDays: this.config.inviteExpiryDays,
      requirePow: this.config.requirePowOnRegister,
      allowIconUploads: this.config.allowIconUploads,
      allowIconUrlProxy: this.config.allowIconUrlProxy,
    };
  }

  /**
   * Initial fallback on an empty data directory: allows creating ONE bootstrap invite
   * token on first call so the initial admin account can be registered in invite mode.
   */
  async createBootstrapInvite(): Promise<{ inviteCode: string; invite: InviteSummary }> {
    return this.storage.withLock('global:users', async () => {
      const users = await this.storage.readUsers();
      if (users.length > 0) {
        throw new AuthError('Bootstrap invite is only available on an empty instance', 403);
      }

      return this.storage.withLock('global:invites', async () => {
        const now = Date.now();
        const invites = await this.storage.readInvites();
        const existingActive = invites.find((i) => i.isBootstrap && !i.usedAt && i.expiresAt > now);
        if (existingActive) {
          throw new AuthError('An initial bootstrap invite code has already been generated', 403);
        }

        const inviteCode = generateInviteCode();
        const expiresAt = now + this.config.inviteExpiryDays * 24 * 60 * 60 * 1000;
        const stored: StoredInvite = {
          id: crypto.randomUUID(),
          codeHash: hashToken(inviteCode),
          codePreview: `${inviteCode.slice(0, 6)}...${inviteCode.slice(-4)}`,
          createdBy: 'bootstrap',
          createdAt: new Date(now).toISOString(),
          expiresAt,
          isBootstrap: true,
        };
        invites.push(stored);
        await this.storage.writeInvites(invites);

        return { inviteCode, invite: toInviteSummary(stored, now) };
      });
    });
  }

  async createInvite(creator: UserPublic): Promise<{ inviteCode: string; invite: InviteSummary }> {
    return this.storage.withLock('global:invites', async () => {
      const now = Date.now();
      const invites = await this.storage.readInvites();
      const inviteCode = generateInviteCode();
      const expiresAt = now + this.config.inviteExpiryDays * 24 * 60 * 60 * 1000;

      const stored: StoredInvite = {
        id: crypto.randomUUID(),
        codeHash: hashToken(inviteCode),
        codePreview: `${inviteCode.slice(0, 6)}...${inviteCode.slice(-4)}`,
        createdBy: creator.username,
        createdAt: new Date(now).toISOString(),
        expiresAt,
      };
      invites.push(stored);
      await this.storage.writeInvites(invites);

      return { inviteCode, invite: toInviteSummary(stored, now) };
    });
  }

  async listInvites(user: UserPublic): Promise<InviteSummary[]> {
    const now = Date.now();
    const invites = await this.storage.readInvites();
    const visible =
      user.role === 'admin' ? invites : invites.filter((i) => i.createdBy === user.username);
    return visible
      .map((inv) => toInviteSummary(inv, now))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async revokeInvite(user: UserPublic, inviteId: string): Promise<boolean> {
    return this.storage.withLock('global:invites', async () => {
      const invites = await this.storage.readInvites();
      const idx = invites.findIndex((i) => i.id === inviteId);
      if (idx === -1) return false;
      const target = invites[idx];
      if (user.role !== 'admin' && target.createdBy !== user.username) {
        return false;
      }
      invites.splice(idx, 1);
      await this.storage.writeInvites(invites);
      return true;
    });
  }

  async register(
    username: string,
    password: string,
    inviteCode?: string,
  ): Promise<{ user: UserPublic; token: string }> {
    const normalized = username.trim().toLowerCase();

    const createdUser = await this.storage.withLock('global:users', async () =>
      this.storage.withLock('global:invites', async () => {
        const users = await this.storage.readUsers();

        if (this.config.maxUsers > 0 && users.length >= this.config.maxUsers) {
          throw new AuthError('Maximum number of accounts reached on this server', 403);
        }

        if (users.some((u) => u.username.toLowerCase() === normalized)) {
          throw new AuthError('Username is already taken', 409);
        }

        let matchedInviteIdx = -1;
        let invites: StoredInvite[] = [];
        const now = Date.now();

        if (this.config.registrationMode === 'invite') {
          const trimmedCode = (inviteCode ?? '').trim();
          if (!trimmedCode) {
            throw new AuthError('An invite code is required to create an account', 403);
          }
          invites = await this.storage.readInvites();
          const codeHash = hashToken(trimmedCode);
          matchedInviteIdx = invites.findIndex((inv) => inv.codeHash === codeHash);
          if (matchedInviteIdx === -1) {
            throw new AuthError('Invalid invite code', 403);
          }
          const matched = invites[matchedInviteIdx];
          if (matched.usedAt) {
            throw new AuthError('Invite code has already been used', 403);
          }
          if (matched.expiresAt <= now) {
            throw new AuthError('Invite code has expired', 403);
          }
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
          createdAt: new Date(now).toISOString(),
          blocked: false,
          lastActiveAt: new Date(now).toISOString(),
        };

        users.push(newUser);
        await this.storage.writeUsers(users);

        if (matchedInviteIdx !== -1) {
          invites[matchedInviteIdx] = {
            ...invites[matchedInviteIdx],
            usedAt: new Date(now).toISOString(),
            usedBy: newUser.username,
          };
          await this.storage.writeInvites(invites);
        }

        return newUser;
      }),
    );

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

    if (user.blocked) {
      throw new AuthError('Account has been blocked by an administrator', 403);
    }

    const nowIso = new Date().toISOString();
    const updatedUser = await this.storage.withLock('global:users', async () => {
      const currentUsers = await this.storage.readUsers();
      const target = currentUsers.find((u) => u.id === user.id);
      if (target) {
        target.lastActiveAt = nowIso;
        await this.storage.writeUsers(currentUsers);
        return target;
      }
      return user;
    });

    const token = await this.createSession(updatedUser.id);
    return { user: toPublicUser(updatedUser), token };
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

    let touchActivity = false;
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
        touchActivity = true;
        await this.storage.writeSessions(sessions);
      }
      return session.userId;
    });

    if (!matchedUserId) return null;
    const users = await this.storage.readUsers();
    const user = users.find((u) => u.id === matchedUserId);
    if (!user || user.blocked) return null;

    if (touchActivity) {
      const nowIso = new Date(now).toISOString();
      await this.storage.withLock('global:users', async () => {
        const latest = await this.storage.readUsers();
        const target = latest.find((u) => u.id === matchedUserId);
        if (target && !target.blocked) {
          target.lastActiveAt = nowIso;
          await this.storage.writeUsers(latest);
        }
      });
      user.lastActiveAt = nowIso;
    }

    return toPublicUser(user);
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

  async listUsers(): Promise<UserPublic[]> {
    const users = await this.storage.readUsers();
    return users.map(toPublicUser).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async setUserBlocked(
    adminId: string,
    targetUserId: string,
    blocked: boolean,
  ): Promise<UserPublic> {
    if (adminId === targetUserId) {
      throw new AuthError('You cannot block your own account', 400);
    }
    const updated = await this.storage.withLock('global:users', async () => {
      const users = await this.storage.readUsers();
      const target = users.find((u) => u.id === targetUserId);
      if (!target) throw new AuthError('User not found', 404);
      if (target.role === 'admin') {
        throw new AuthError('Admin accounts cannot be blocked', 400);
      }
      target.blocked = blocked;
      await this.storage.writeUsers(users);
      return target;
    });
    if (blocked) {
      await this.invalidateAllUserSessions(targetUserId);
    }
    return toPublicUser(updated);
  }

  async deleteUser(adminId: string, targetUserId: string): Promise<void> {
    if (adminId === targetUserId) {
      throw new AuthError('You cannot delete your own account', 400);
    }
    await this.storage.withLock('global:users', async () => {
      const users = await this.storage.readUsers();
      const idx = users.findIndex((u) => u.id === targetUserId);
      if (idx === -1) throw new AuthError('User not found', 404);
      if (users[idx].role === 'admin') {
        throw new AuthError('Admin accounts cannot be deleted', 400);
      }
      users.splice(idx, 1);
      await this.storage.writeUsers(users);
    });
    await this.invalidateAllUserSessions(targetUserId);
    await this.storage.deleteUserData(targetUserId);
  }

  async pruneDormantUsers(
    adminId: string,
    inactiveDays: number,
  ): Promise<{ removedCount: number; removedUsernames: string[] }> {
    const cutoffMs = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;
    const removed = await this.storage.withLock('global:users', async () => {
      const users = await this.storage.readUsers();
      const toRemove: StoredUser[] = [];
      const toKeep: StoredUser[] = [];

      for (const u of users) {
        const lastMs = Date.parse(u.lastActiveAt ?? u.createdAt);
        const isDormant = Number.isFinite(lastMs) && lastMs <= cutoffMs;
        if (u.id !== adminId && u.role !== 'admin' && isDormant) {
          toRemove.push(u);
        } else {
          toKeep.push(u);
        }
      }

      if (toRemove.length > 0) {
        await this.storage.writeUsers(toKeep);
      }
      return toRemove;
    });

    for (const u of removed) {
      await this.invalidateAllUserSessions(u.id);
      await this.storage.deleteUserData(u.id);
    }

    return {
      removedCount: removed.length,
      removedUsernames: removed.map((u) => u.username),
    };
  }
}
