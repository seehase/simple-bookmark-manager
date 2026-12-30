import type { UserConfig, UserPublic } from '@sbm/shared';
import { Component, lazy, type ReactNode, Suspense, useCallback, useEffect, useState } from 'react';
import { authApi } from './api/client';
import { LandingPage } from './components/LandingPage';
import { I18nProvider } from './i18n';

const WorkspaceView = lazy(() =>
  import('./components/WorkspaceView').then((m) => ({ default: m.WorkspaceView })),
);

class AppErrorBoundary extends Component<{ children: ReactNode }, { errorMessage: string | null }> {
  state = { errorMessage: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { errorMessage: error instanceof Error ? error.message : String(error) };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <main className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h1 className="text-base font-semibold text-red-600 dark:text-red-400">
              Something went wrong rendering SBM
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium px-3 py-1.5 cursor-pointer"
            >
              Reload
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [features, setFeatures] = useState<{
    allowIconUploads: boolean;
    allowIconUrlProxy: boolean;
  }>({ allowIconUploads: false, allowIconUrlProxy: false });
  const [loading, setLoading] = useState(true);
  const [showStartPage, setShowStartPage] = useState(false);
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
      .session()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.user) {
          setUser(res.user);
          setFeatures(
            res.features ?? {
              allowIconUploads: res.user.role === 'admin',
              allowIconUrlProxy: res.user.role === 'admin',
            },
          );
        } else {
          setUser(null);
        }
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
      setShowStartPage(false);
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

  if (!user || showStartPage) {
    return (
      <I18nProvider>
        <LandingPage
          currentUser={user}
          onBackToBookmarks={user ? () => setShowStartPage(false) : undefined}
          onAuthenticated={(authedUser) => {
            setShowStartPage(false);
            setUser(authedUser);
            setFeatures({
              allowIconUploads: authedUser.role === 'admin',
              allowIconUrlProxy: authedUser.role === 'admin',
            });
            authApi
              .me()
              .then((res) => {
                if (res.features) setFeatures(res.features);
              })
              .catch(() => {});
          }}
          backendVersion={backendVersion}
        />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider>
      <AppErrorBoundary>
        <Suspense
          fallback={
            <main className="min-h-screen flex items-center justify-center p-6">
              <p className="text-sm text-slate-600 dark:text-slate-400">Loading workspace...</p>
            </main>
          }
        >
          <WorkspaceView
            user={user}
            features={features}
            backendVersion={backendVersion}
            onThemeChange={applyTheme}
            onShowStartPage={() => setShowStartPage(true)}
            onLogout={() => void handleLogout()}
          />
        </Suspense>
      </AppErrorBoundary>
    </I18nProvider>
  );
}
