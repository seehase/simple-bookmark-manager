import type { HealthResponse, UserPublic } from '@sbm/shared';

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
  me(): Promise<{ user: UserPublic }> {
    return apiFetch<{ user: UserPublic }>('/api/auth/me');
  },
  async login(username: string, password: string): Promise<{ user: UserPublic }> {
    const result = await apiFetch<{ user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    clearCsrfToken();
    return result;
  },
  async register(username: string, password: string): Promise<{ user: UserPublic }> {
    const result = await apiFetch<{ user: UserPublic }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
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
