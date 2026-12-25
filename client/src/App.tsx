import { useCallback, useEffect, useState } from 'react';
import type { UserConfig, UserPublic } from '@sbm/shared';
import { authApi } from './api/client';
import { AuthView } from './components/AuthView';
import { WorkspaceView } from './components/WorkspaceView';

export function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendVersion, setBackendVersion] = useState<string>('...');

  const applyTheme = useCallback((theme: UserConfig['theme']) => {
    const prefersDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  useEffect(() => {
    let active = true;

    authApi
      .health()
      .then((data) => {
        if (active) setBackendVersion(data.version);
      })
      .catch(() => {
        if (active) setBackendVersion('offline');
      });

    authApi
      .me()
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogout(): Promise<void> {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading SBM...</p>
      </main>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={setUser} backendVersion={backendVersion} />;
  }

  return (
    <WorkspaceView
      user={user}
      backendVersion={backendVersion}
      onThemeChange={applyTheme}
      onLogout={() => void handleLogout()}
    />
  );
}
