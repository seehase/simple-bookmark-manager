import { useEffect, useState } from 'react';
import type { HealthResponse } from '@sbm/shared';

export function App() {
  const [backendVersion, setBackendVersion] = useState<string>('...');

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? (res.json() as Promise<HealthResponse>) : null))
      .then((data) => {
        if (active && data) {
          setBackendVersion(data.version);
        }
      })
      .catch(() => {
        if (active) setBackendVersion('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm text-center">
        <h1 className="text-2xl font-bold tracking-tight">SBM — Simple Bookmark Manager</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Frontend v{__APP_VERSION__} · Backend v{backendVersion}
        </p>
      </div>
    </main>
  );
}
