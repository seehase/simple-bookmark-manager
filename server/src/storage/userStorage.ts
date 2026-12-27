import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  UUID_REGEX,
  bookmarkListSchema,
  trashEntrySchema,
  userConfigSchema,
  type BookmarkList,
  type TrashEntry,
  type UserConfig,
  type WorkspacePayload,
} from '@sbm/shared';

export interface StoredUser {
  id: string;
  username: string;
  passwordHash: string;
  role: 'admin' | 'user';
  createdAt: string;
  blocked?: boolean;
  lastActiveAt?: string;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}

export interface StoredInvite {
  id: string;
  codeHash: string;
  codePreview: string;
  createdBy: string;
  createdAt: string;
  expiresAt: number;
  usedAt?: string;
  usedBy?: string;
  isBootstrap?: boolean;
}

export class PathSecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathSecurityError';
  }
}

export class QuotaExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'QuotaExceededError';
  }
}

export interface StorageQuotaOptions {
  maxUserStorageBytes?: number;
  maxDataVolumeBytes?: number;
}

export class UserStorageService {
  private readonly dataRoot: string;
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly maxUserStorageBytes: number;
  private readonly maxDataVolumeBytes: number;

  constructor(dataRoot: string, quotas: StorageQuotaOptions = {}) {
    this.dataRoot = path.resolve(dataRoot);
    this.maxUserStorageBytes = quotas.maxUserStorageBytes ?? 10 * 1024 * 1024;
    this.maxDataVolumeBytes = quotas.maxDataVolumeBytes ?? 5 * 1024 * 1024 * 1024;
  }

  async getDirectorySizeBytes(dirPath: string): Promise<number> {
    let total = 0;
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          total += await this.getDirectorySizeBytes(full);
        } else if (entry.isFile()) {
          const stat = await fs.stat(full).catch(() => null);
          if (stat) total += stat.size;
        }
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return 0;
      }
      throw err;
    }
    return total;
  }

  async getUserStorageBytes(userId: string): Promise<number> {
    return this.getDirectorySizeBytes(this.userDir(userId));
  }

  async getTotalDataStorageBytes(): Promise<number> {
    return this.getDirectorySizeBytes(this.dataRoot);
  }

  async assertUserWriteQuota(
    userId: string,
    newFileBytes: number,
    existingFilePath?: string,
  ): Promise<void> {
    let existingBytes = 0;
    if (existingFilePath) {
      const stat = await fs.stat(existingFilePath).catch(() => null);
      if (stat) existingBytes = stat.size;
    }
    const deltaBytes = Math.max(0, newFileBytes - existingBytes);
    // Always allow shrinking or equal-size overwrites so users can free space
    if (deltaBytes === 0) return;

    const [userBytes, totalBytes] = await Promise.all([
      this.getUserStorageBytes(userId),
      this.getTotalDataStorageBytes(),
    ]);
    if (userBytes + deltaBytes > this.maxUserStorageBytes) {
      const limitMb = Math.round((this.maxUserStorageBytes / (1024 * 1024)) * 10) / 10;
      throw new QuotaExceededError(`User storage quota exceeded (${limitMb} MB max)`);
    }
    if (totalBytes + deltaBytes > this.maxDataVolumeBytes) {
      throw new QuotaExceededError('Server data volume capacity limit reached');
    }
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dataRoot, { recursive: true });
    await fs.mkdir(path.join(this.dataRoot, 'users'), { recursive: true });
    await fs.mkdir(path.join(this.dataRoot, 'cache', 'favicons'), { recursive: true });
  }

  getDataRoot(): string {
    return this.dataRoot;
  }

  /**
   * Validates that an identifier is a strict UUID to prevent path traversal.
   */
  assertUuid(id: string, label = 'id'): void {
    if (!UUID_REGEX.test(id)) {
      throw new PathSecurityError(`Invalid ${label}: must be a UUID`);
    }
  }

  /**
   * Resolves a path strictly inside dataRoot, enforcing a trailing path separator
   * boundary check so sibling prefix paths (e.g. /data-evil) cannot bypass it.
   */
  resolveInsideRoot(...segments: string[]): string {
    const resolved = path.resolve(this.dataRoot, ...segments);
    const boundary = this.dataRoot.endsWith(path.sep)
      ? this.dataRoot
      : `${this.dataRoot}${path.sep}`;
    if (!resolved.startsWith(boundary)) {
      throw new PathSecurityError('Resolved path escapes data root boundary');
    }
    return resolved;
  }

  /**
   * Serializes mutations per lock key (e.g. userId or 'global:users') to prevent
   * concurrent read-modify-write races.
   */
  async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.locks.set(key, chained);

    try {
      await previous;
      return await fn();
    } finally {
      release();
      if (this.locks.get(key) === chained) {
        this.locks.delete(key);
      }
    }
  }

  /**
   * Atomically writes JSON to disk via temp file + rename.
   */
  async writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
    const boundary = this.dataRoot.endsWith(path.sep)
      ? this.dataRoot
      : `${this.dataRoot}${path.sep}`;
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(boundary)) {
      throw new PathSecurityError('Refusing to write outside data root');
    }
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    const tmpPath = `${resolved}.tmp.${crypto.randomBytes(6).toString('hex')}`;
    const serialized = `${JSON.stringify(data, null, 2)}\n`;
    await fs.writeFile(tmpPath, serialized, { encoding: 'utf-8', mode: 0o600 });
    await fs.rename(tmpPath, resolved);
  }

  async readJsonOrNull<T>(filePath: string): Promise<T | null> {
    try {
      const raw = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  // --- Global Users Registry ---

  private usersFilePath(): string {
    return this.resolveInsideRoot('users.json');
  }

  async readUsers(): Promise<StoredUser[]> {
    const users = await this.readJsonOrNull<StoredUser[]>(this.usersFilePath());
    return users ?? [];
  }

  async writeUsers(users: StoredUser[]): Promise<void> {
    await this.writeJsonAtomic(this.usersFilePath(), users);
  }

  // --- Global Sessions Store ---

  private sessionsFilePath(): string {
    return this.resolveInsideRoot('sessions.json');
  }

  async readSessions(): Promise<StoredSession[]> {
    const sessions = await this.readJsonOrNull<StoredSession[]>(this.sessionsFilePath());
    return sessions ?? [];
  }

  async writeSessions(sessions: StoredSession[]): Promise<void> {
    await this.writeJsonAtomic(this.sessionsFilePath(), sessions);
  }

  // --- Global Invites Store ---

  private invitesFilePath(): string {
    return this.resolveInsideRoot('invites.json');
  }

  async readInvites(): Promise<StoredInvite[]> {
    const invites = await this.readJsonOrNull<StoredInvite[]>(this.invitesFilePath());
    return invites ?? [];
  }

  async writeInvites(invites: StoredInvite[]): Promise<void> {
    await this.writeJsonAtomic(this.invitesFilePath(), invites);
  }

  // --- Per-User Workspace Files ---

  private userDir(userId: string): string {
    this.assertUuid(userId, 'userId');
    return this.resolveInsideRoot('users', userId);
  }

  private userConfigPath(userId: string): string {
    this.assertUuid(userId, 'userId');
    return this.resolveInsideRoot('users', userId, 'config.json');
  }

  private userListsDir(userId: string): string {
    this.assertUuid(userId, 'userId');
    return this.resolveInsideRoot('users', userId, 'lists');
  }

  private userListPath(userId: string, listId: string): string {
    this.assertUuid(userId, 'userId');
    this.assertUuid(listId, 'listId');
    return this.resolveInsideRoot('users', userId, 'lists', `${listId}.json`);
  }

  private userTrashPath(userId: string): string {
    this.assertUuid(userId, 'userId');
    return this.resolveInsideRoot('users', userId, 'trash.json');
  }

  async readTrash(userId: string): Promise<TrashEntry[]> {
    const raw = await this.readJsonOrNull<unknown>(this.userTrashPath(userId));
    if (!Array.isArray(raw)) return [];
    const parsed: TrashEntry[] = [];
    for (const item of raw) {
      const res = trashEntrySchema.safeParse(item);
      if (res.success) parsed.push(res.data);
    }
    return parsed;
  }

  async writeTrash(userId: string, entries: TrashEntry[]): Promise<TrashEntry[]> {
    const trimmed = entries.slice(0, 100);
    await this.writeJsonAtomic(this.userTrashPath(userId), trimmed);
    return trimmed;
  }

  async addTrashEntry(userId: string, entry: TrashEntry): Promise<TrashEntry[]> {
    const existing = await this.readTrash(userId);
    return this.writeTrash(userId, [entry, ...existing]);
  }

  async deleteUserData(userId: string): Promise<void> {
    this.assertUuid(userId, 'userId');
    const dir = this.resolveInsideRoot('users', userId);
    await fs.rm(dir, { recursive: true, force: true });
  }

  private userIconPaths(userId: string, iconId: string): { binPath: string; metaPath: string } {
    this.assertUuid(userId, 'userId');
    this.assertUuid(iconId, 'iconId');
    return {
      binPath: this.resolveInsideRoot('users', userId, 'icons', `${iconId}.bin`),
      metaPath: this.resolveInsideRoot('users', userId, 'icons', `${iconId}.type`),
    };
  }

  async writeUserIcon(userId: string, iconId: string, buffer: Buffer, mime: string): Promise<void> {
    await this.assertUserWriteQuota(userId, buffer.length + 64);
    const { binPath, metaPath } = this.userIconPaths(userId, iconId);
    await fs.mkdir(path.dirname(binPath), { recursive: true });
    const tmpBin = `${binPath}.tmp.${crypto.randomBytes(6).toString('hex')}`;
    await fs.writeFile(tmpBin, buffer, { mode: 0o600 });
    await fs.rename(tmpBin, binPath);
    const tmpMeta = `${metaPath}.tmp.${crypto.randomBytes(6).toString('hex')}`;
    await fs.writeFile(tmpMeta, mime, { encoding: 'utf-8', mode: 0o600 });
    await fs.rename(tmpMeta, metaPath);
  }

  async readUserIcon(
    userId: string,
    iconId: string,
  ): Promise<{ buffer: Buffer; mime: string } | null> {
    const { binPath, metaPath } = this.userIconPaths(userId, iconId);
    try {
      const [buffer, mime] = await Promise.all([
        fs.readFile(binPath),
        fs.readFile(metaPath, 'utf-8'),
      ]);
      return { buffer, mime: mime.trim() };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }

  async countUserIcons(userId: string): Promise<number> {
    this.assertUuid(userId, 'userId');
    const dir = this.resolveInsideRoot('users', userId, 'icons');
    try {
      const files = await fs.readdir(dir);
      return files.filter((f) => f.endsWith('.bin')).length;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return 0;
      }
      throw err;
    }
  }

  async readUserConfig(userId: string): Promise<UserConfig | null> {
    const raw = await this.readJsonOrNull<unknown>(this.userConfigPath(userId));
    if (!raw) return null;
    return userConfigSchema.parse(raw);
  }

  async writeUserConfig(userId: string, config: UserConfig): Promise<UserConfig> {
    const validated = userConfigSchema.parse(config);
    const configPath = this.userConfigPath(userId);
    const estBytes = Buffer.byteLength(JSON.stringify(validated), 'utf-8');
    await this.assertUserWriteQuota(userId, estBytes, configPath);
    await this.writeJsonAtomic(configPath, validated);
    return validated;
  }

  async readList(userId: string, listId: string): Promise<BookmarkList | null> {
    const raw = await this.readJsonOrNull<unknown>(this.userListPath(userId, listId));
    if (!raw) return null;
    return bookmarkListSchema.parse(raw);
  }

  async writeList(userId: string, list: BookmarkList): Promise<BookmarkList> {
    const validated = bookmarkListSchema.parse(list);
    const listPath = this.userListPath(userId, validated.id);
    const estBytes = Buffer.byteLength(JSON.stringify(validated), 'utf-8');
    await this.assertUserWriteQuota(userId, estBytes, listPath);
    await this.writeJsonAtomic(listPath, validated);
    return validated;
  }

  async deleteList(userId: string, listId: string): Promise<boolean> {
    try {
      await fs.unlink(this.userListPath(userId, listId));
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return false;
      }
      throw err;
    }
  }

  async readAllLists(userId: string): Promise<Record<string, BookmarkList>> {
    const dir = this.userListsDir(userId);
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return {};
      }
      throw err;
    }

    const lists: Record<string, BookmarkList> = {};
    for (const file of entries) {
      if (!file.endsWith('.json')) continue;
      const listId = file.slice(0, -5);
      if (!UUID_REGEX.test(listId)) continue;
      const parsed = await this.readList(userId, listId);
      if (parsed) {
        lists[parsed.id] = parsed;
      }
    }
    return lists;
  }

  async readWorkspace(
    userId: string,
  ): Promise<{ workspace: WorkspacePayload; etag: string } | null> {
    const config = await this.readUserConfig(userId);
    if (!config) return null;
    const lists = await this.readAllLists(userId);
    const workspace: WorkspacePayload = { config, lists };
    const hash = crypto
      .createHash('sha256')
      .update(JSON.stringify(workspace))
      .digest('hex')
      .slice(0, 24);
    return { workspace, etag: `"${hash}"` };
  }

  async seedStarterWorkspace(userId: string): Promise<WorkspacePayload> {
    this.assertUuid(userId, 'userId');
    await fs.mkdir(this.userDir(userId), { recursive: true });
    await fs.mkdir(this.userListsDir(userId), { recursive: true });

    const boardId = crypto.randomUUID();
    const list1Id = crypto.randomUUID();
    const list2Id = crypto.randomUUID();
    const list3Id = crypto.randomUUID();

    const list1: BookmarkList = {
      id: list1Id,
      title: 'Getting Started',
      color: '#3b82f6',
      icon: { type: 'lucide', value: 'rocket' },
      collapsed: false,
      items: [
        {
          id: crypto.randomUUID(),
          title: 'GitHub',
          url: 'https://github.com',
          icon: { type: 'auto', value: '' },
        },
        {
          id: crypto.randomUUID(),
          title: 'MDN Web Docs',
          url: 'https://developer.mozilla.org',
          icon: { type: 'auto', value: '' },
        },
      ],
    };

    const list2: BookmarkList = {
      id: list2Id,
      title: 'News & Reading',
      color: '#10b981',
      icon: { type: 'lucide', value: 'newspaper' },
      collapsed: false,
      items: [
        {
          id: crypto.randomUUID(),
          title: 'Hacker News',
          url: 'https://news.ycombinator.com',
          icon: { type: 'auto', value: '' },
        },
        {
          id: crypto.randomUUID(),
          title: 'Wikipedia',
          url: 'https://www.wikipedia.org',
          icon: { type: 'auto', value: '' },
        },
      ],
    };

    const list3: BookmarkList = {
      id: list3Id,
      title: 'Media & Tools',
      color: '#8b5cf6',
      icon: { type: 'lucide', value: 'film' },
      collapsed: false,
      items: [
        {
          id: crypto.randomUUID(),
          title: 'YouTube',
          url: 'https://www.youtube.com',
          icon: { type: 'auto', value: '' },
        },
      ],
    };

    const config: UserConfig = {
      schemaVersion: 1,
      theme: 'system',
      columnCount: 4,
      openLinksInNewTab: true,
      showListBorders: true,
      listTitleSize: 'md',
      bookmarkTitleSize: 'md',
      showQuickLinks: true,
      sortMode: 'manual',
      newBookmarkPosition: 'top',
      language: 'en',
      defaultBoardMode: 'last',
      searchEngine: {
        name: 'DuckDuckGo',
        urlTemplate: 'https://duckduckgo.com/?q=%s',
      },
      quickLinks: [
        {
          id: crypto.randomUUID(),
          title: 'GitHub',
          url: 'https://github.com',
          icon: { type: 'auto', value: '' },
        },
        {
          id: crypto.randomUUID(),
          title: 'Wikipedia',
          url: 'https://www.wikipedia.org',
          icon: { type: 'auto', value: '' },
        },
      ],
      activeBoardId: boardId,
      boards: [
        {
          id: boardId,
          title: 'Home',
          columns: [[list1Id], [list2Id], [list3Id], []],
        },
      ],
    };

    await this.writeList(userId, list1);
    await this.writeList(userId, list2);
    await this.writeList(userId, list3);
    await this.writeUserConfig(userId, config);

    return {
      config,
      lists: {
        [list1Id]: list1,
        [list2Id]: list2,
        [list3Id]: list3,
      },
    };
  }
}
