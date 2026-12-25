import { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import type { UserPublic } from '@sbm/shared';
import { authApi } from './api/client';
import { AuthView } from './components/AuthView';

export function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [backendVersion, setBackendVersion] = useState<string>('...');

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
    <main className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-bold text-lg">SBM</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Signed in as {user.username}
          </span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </header>
      <div className="flex-1 flex items-center justify-center p-6">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Workspace ready · Frontend v{__APP_VERSION__} · Backend v{backendVersion}
        </p>
      </div>
    </main>
  );
}
