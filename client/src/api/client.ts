import type {
  AuthConfigResponse,
  Board,
  BookmarkItem,
  BookmarkList,
  HealthResponse,
  IconConfig,
  InviteSummary,
  PowChallengeResponse,
  PowSolution,
  TrashEntry,
  UserConfig,
  UserPublic,
  WorkspacePayload,
} from '@sbm/shared';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let cachedCsrfToken: string | null = null;

export function clearCsrfToken(): void {
  cachedCsrfToken = null;
}

export async function ensureCsrfToken(forceRefresh = false): Promise<string> {
  if (cachedCsrfToken && !forceRefresh) {
    return cachedCsrfToken;
  }
  const res = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new ApiError('Failed to initialize CSRF token', res.status);
  }
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return cachedCsrfToken;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { skipCsrf?: boolean } = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const headers = new Headers(options.headers);

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (isMutation && !options.skipCsrf) {
    const token = await ensureCsrfToken();
    headers.set('X-CSRF-Token', token);
  }

  const res = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (res.status === 403 && isMutation && !options.skipCsrf) {
    // Retry once with a fresh CSRF token (e.g. after cookie rotation)
    const freshToken = await ensureCsrfToken(true);
    headers.set('X-CSRF-Token', freshToken);
    const retry = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'include',
    });
    if (!retry.ok) {
      const errBody = (await retry.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(errBody.error ?? 'Request failed', retry.status);
    }
    return (await retry.json()) as T;
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(errBody.error ?? 'Request failed', res.status);
  }

  return (await res.json()) as T;
}

export const authApi = {
  health(): Promise<HealthResponse> {
    return apiFetch<HealthResponse>('/api/health');
  },
  config(): Promise<AuthConfigResponse> {
    return apiFetch<AuthConfigResponse>('/api/auth/config');
  },
  pow(): Promise<PowChallengeResponse> {
    return apiFetch<PowChallengeResponse>('/api/auth/pow');
  },
  createBootstrapInvite(): Promise<{ inviteCode: string; invite: InviteSummary }> {
    return apiFetch<{ inviteCode: string; invite: InviteSummary }>('/api/auth/bootstrap-invite', {
      method: 'POST',
    });
  },
  listInvites(): Promise<{ invites: InviteSummary[] }> {
    return apiFetch<{ invites: InviteSummary[] }>('/api/auth/invites');
  },
  createInvite(): Promise<{ inviteCode: string; invite: InviteSummary }> {
    return apiFetch<{ inviteCode: string; invite: InviteSummary }>('/api/auth/invites', {
      method: 'POST',
    });
  },
  revokeInvite(inviteId: string): Promise<{ ok: boolean }> {
    return apiFetch<{ ok: boolean }>(`/api/auth/invites/${inviteId}`, {
      method: 'DELETE',
    });
  },
  session(): Promise<{
    authenticated: boolean;
    user: UserPublic | null;
    features?: { allowIconUploads: boolean; allowIconUrlProxy: boolean };
  }> {
    return apiFetch<{
      authenticated: boolean;
      user: UserPublic | null;
      features?: { allowIconUploads: boolean; allowIconUrlProxy: boolean };
    }>('/api/auth/session');
  },
  me(): Promise<{
    user: UserPublic;
    features?: { allowIconUploads: boolean; allowIconUrlProxy: boolean };
  }> {
    return apiFetch<{
      user: UserPublic;
      features?: { allowIconUploads: boolean; allowIconUrlProxy: boolean };
    }>('/api/auth/me');
  },
  async login(username: string, password: string): Promise<{ user: UserPublic }> {
    const result = await apiFetch<{ user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    clearCsrfToken();
    return result;
  },
  async register(
    username: string,
    password: string,
    inviteCode?: string,
    extras?: { website?: string; pow?: PowSolution },
  ): Promise<{ user: UserPublic }> {
    const result = await apiFetch<{ user: UserPublic }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        inviteCode,
        website: extras?.website,
        pow: extras?.pow,
      }),
    });
    clearCsrfToken();
    return result;
  },
  async logout(): Promise<{ ok: boolean }> {
    const result = await apiFetch<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
    clearCsrfToken();
    return result;
  },
};

export const workspaceApi = {
  async getWorkspace(etag?: string | null): Promise<{
    notModified: boolean;
    workspace?: WorkspacePayload;
    etag: string | null;
  }> {
    const headers: Record<string, string> = {};
    if (etag) headers['If-None-Match'] = etag;
    const res = await fetch('/api/workspace', {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (res.status === 304) {
      return { notModified: true, etag: res.headers.get('ETag') ?? etag ?? null };
    }
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(errBody.error ?? 'Failed to load workspace', res.status);
    }
    const workspace = (await res.json()) as WorkspacePayload;
    return {
      notModified: false,
      workspace,
      etag: res.headers.get('ETag'),
    };
  },

  updateConfig(patch: Partial<UserConfig>): Promise<{ config: UserConfig }> {
    return apiFetch<{ config: UserConfig }>('/api/config', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  createBoard(title: string): Promise<{ board: Board; config: UserConfig }> {
    return apiFetch<{ board: Board; config: UserConfig }>('/api/boards', {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  },

  updateBoard(
    boardId: string,
    patch: { title?: string; columns?: string[][] },
  ): Promise<{ board: Board; config: UserConfig }> {
    return apiFetch<{ board: Board; config: UserConfig }>(`/api/boards/${boardId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteBoard(boardId: string): Promise<{ config: UserConfig }> {
    return apiFetch<{ config: UserConfig }>(`/api/boards/${boardId}`, {
      method: 'DELETE',
    });
  },

  createList(payload: {
    boardId?: string;
    columnIndex?: number;
    title: string;
    color?: string;
    icon?: IconConfig;
    items?: BookmarkItem[];
  }): Promise<{ list: BookmarkList; config: UserConfig }> {
    return apiFetch<{ list: BookmarkList; config: UserConfig }>('/api/lists', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateList(
    listId: string,
    patch: Partial<Omit<BookmarkList, 'id'>>,
  ): Promise<{ list: BookmarkList }> {
    return apiFetch<{ list: BookmarkList }>(`/api/lists/${listId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteList(listId: string): Promise<{ config: UserConfig }> {
    return apiFetch<{ config: UserConfig }>(`/api/lists/${listId}`, {
      method: 'DELETE',
    });
  },

  deleteBookmark(listId: string, itemId: string): Promise<{ list: BookmarkList }> {
    return apiFetch<{ list: BookmarkList }>(`/api/lists/${listId}/items/${itemId}`, {
      method: 'DELETE',
    });
  },

  transferList(
    listId: string,
    payload: { targetBoardId: string; mode: 'move' | 'copy'; targetColumnIndex?: number },
  ): Promise<{ list: BookmarkList; config: UserConfig }> {
    return apiFetch<{ list: BookmarkList; config: UserConfig }>(`/api/lists/${listId}/transfer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  moveItem(payload: {
    sourceListId: string;
    targetListId: string;
    itemId: string;
    targetIndex: number;
  }): Promise<{ sourceList: BookmarkList; targetList: BookmarkList }> {
    return apiFetch<{ sourceList: BookmarkList; targetList: BookmarkList }>(
      '/api/lists/move-item',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },
};

export const toolsApi = {
  async fetchTitle(url: string): Promise<string | null> {
    const res = await apiFetch<{ title: string | null }>(
      `/api/metadata?url=${encodeURIComponent(url)}`,
    );
    return res.title;
  },
  importBookmarks(
    format: 'json' | 'html',
    content: string,
  ): Promise<{ importedBoards: number; importedLists: number; importedBookmarks: number }> {
    return apiFetch<{ importedBoards: number; importedLists: number; importedBookmarks: number }>(
      '/api/import',
      {
        method: 'POST',
        body: JSON.stringify({ format, content }),
      },
    );
  },
  refreshFaviconCache(): Promise<{ cleared: number; cacheVersion: number }> {
    return apiFetch<{ cleared: number; cacheVersion: number }>('/api/favicon/refresh', {
      method: 'POST',
    });
  },
  uploadUserIcon(dataBase64: string): Promise<{ iconId: string; mime: string }> {
    return apiFetch<{ iconId: string; mime: string }>('/api/user-icons/upload', {
      method: 'POST',
      body: JSON.stringify({ dataBase64 }),
    });
  },
  checkBrokenLinks(
    urls: string[],
  ): Promise<{ brokenUrls: string[]; checkedCount: number; skippedCount: number }> {
    return apiFetch<{ brokenUrls: string[]; checkedCount: number; skippedCount: number }>(
      '/api/tools/check-links',
      {
        method: 'POST',
        body: JSON.stringify({ urls }),
      },
    );
  },
};

export const trashApi = {
  list(): Promise<{ items: TrashEntry[] }> {
    return apiFetch<{ items: TrashEntry[] }>('/api/trash');
  },
  restore(
    entryId: string,
    target?: {
      targetBoardId?: string;
      targetColumnIndex?: number;
      targetListId?: string;
      targetIndex?: number;
    },
  ): Promise<{ workspace: WorkspacePayload }> {
    return apiFetch<{ workspace: WorkspacePayload }>(`/api/trash/${entryId}/restore`, {
      method: 'POST',
      body: JSON.stringify(target ?? {}),
    });
  },
  remove(entryId: string): Promise<{ ok: boolean }> {
    return apiFetch<{ ok: boolean }>(`/api/trash/${entryId}`, {
      method: 'DELETE',
    });
  },
  empty(): Promise<{ ok: boolean }> {
    return apiFetch<{ ok: boolean }>('/api/trash', {
      method: 'DELETE',
    });
  },
};

export const adminApi = {
  listUsers(): Promise<{ users: UserPublic[] }> {
    return apiFetch<{ users: UserPublic[] }>('/api/auth/admin/users');
  },
  setUserBlocked(userId: string, blocked: boolean): Promise<{ user: UserPublic }> {
    return apiFetch<{ user: UserPublic }>(`/api/auth/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ blocked }),
    });
  },
  deleteUser(userId: string): Promise<{ ok: boolean }> {
    return apiFetch<{ ok: boolean }>(`/api/auth/admin/users/${userId}`, {
      method: 'DELETE',
    });
  },
  pruneDormantUsers(
    inactiveDays: number,
  ): Promise<{ removedCount: number; removedUsernames: string[] }> {
    return apiFetch<{ removedCount: number; removedUsernames: string[] }>(
      '/api/auth/admin/users/prune',
      {
        method: 'POST',
        body: JSON.stringify({ inactiveDays }),
      },
    );
  },
};

export interface LegalPageSummary {
  slug: string;
  title: string;
}

export const legalApi = {
  list(lang?: string): Promise<{ pages: LegalPageSummary[] }> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return apiFetch<{ pages: LegalPageSummary[] }>(`/api/legal${qs}`);
  },
  get(slug: string, lang?: string): Promise<{ slug: string; title: string; content: string }> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return apiFetch<{ slug: string; title: string; content: string }>(
      `/api/legal/${encodeURIComponent(slug)}${qs}`,
    );
  },
};

export interface DocPageSummary {
  slug: string;
  title: string;
  description: string;
}

export const docsApi = {
  list(lang?: string): Promise<{ pages: DocPageSummary[] }> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return apiFetch<{ pages: DocPageSummary[] }>(`/api/docs${qs}`);
  },
  get(slug: string, lang?: string): Promise<{ slug: string; title: string; content: string }> {
    const qs = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return apiFetch<{ slug: string; title: string; content: string }>(
      `/api/docs/${encodeURIComponent(slug)}${qs}`,
    );
  },
};
