import type { AuthConfigResponse, PowChallengeResponse, UserPublic } from '@sbm/shared';
import { Bookmark, ExternalLink, KeyRound, Lock, ShieldCheck, Sparkles, User } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { ApiError, authApi } from '../api/client';
import { useI18n } from '../i18n';
import { getPasswordStrengthLabel } from '../utils/passwordStrength';
import { solvePowChallenge } from '../utils/powSolver';

interface AuthViewProps {
  onAuthenticated: (user: UserPublic) => void;
  backendVersion: string;
  embedded?: boolean;
}

export function AuthView({ onAuthenticated, backendVersion, embedded = false }: AuthViewProps) {
  const { t } = useI18n();
  const initialInvite =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('invite') ?? '')
      : '';

  const [mode, setMode] = useState<'login' | 'register'>(initialInvite ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [honeypot, setHoneypot] = useState('');
  const [powChallenge, setPowChallenge] = useState<PowChallengeResponse | null>(null);
  const [verifyingPow, setVerifyingPow] = useState(false);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    authApi
      .config()
      .then((cfg) => {
        if (!active) return;
        setAuthConfig(cfg);
        if (cfg.needsBootstrap && !initialInvite) {
          setMode('register');
        }
      })
      .catch(() => {
        // Ignore; server will validate on submit
      });
    return () => {
      active = false;
    };
  }, [initialInvite]);

  const isInviteMode = (authConfig?.registrationMode ?? 'invite') === 'invite';
  const requirePow = Boolean(authConfig?.requirePow);
  const strength = mode === 'register' ? getPasswordStrengthLabel(password) : null;

  useEffect(() => {
    if (mode !== 'register' || !requirePow) return;
    let active = true;
    authApi
      .pow()
      .then((challenge) => {
        if (active) setPowChallenge(challenge);
      })
      .catch(() => {
        // Will retry on submit
      });
    return () => {
      active = false;
    };
  }, [mode, requirePow]);

  async function handleGenerateBootstrapInvite(): Promise<void> {
    setError(null);
    setBootstrapping(true);
    try {
      const res = await authApi.createBootstrapInvite();
      setInviteCode(res.inviteCode);
      setAuthConfig((prev) => (prev ? { ...prev, bootstrapInviteIssued: true } : prev));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate initial invite code.');
    } finally {
      setBootstrapping(false);
    }
  }

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let result: { user: UserPublic };
      if (mode === 'login') {
        result = await authApi.login(username, password);
      } else {
        let powSolution: Awaited<ReturnType<typeof solvePowChallenge>> | undefined;
        if (requirePow) {
          setVerifyingPow(true);
          try {
            const challenge = powChallenge ?? (await authApi.pow());
            powSolution = await solvePowChallenge(challenge);
          } finally {
            setVerifyingPow(false);
          }
        }
        result = await authApi.register(username, password, isInviteMode ? inviteCode : undefined, {
          website: honeypot || undefined,
          pow: powSolution,
        });
      }
      if (initialInvite && typeof window !== 'undefined') {
        window.history.replaceState({}, '', window.location.pathname);
      }
      onAuthenticated(result.user);
    } catch (err) {
      if (mode === 'register' && requirePow) {
        authApi
          .pow()
          .then(setPowChallenge)
          .catch(() => {});
      }
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const card = (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm">
      <div className="flex items-center justify-center gap-2 mb-6">
        <div className="p-2 rounded-xl bg-blue-600 text-white">
          <Bookmark className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">SBM</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Simple Bookmark Manager</p>
        </div>
      </div>

      <p className="text-xs text-center text-slate-500 dark:text-slate-400 leading-relaxed mb-5">
        {t('auth.description')}
      </p>

      <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 mb-6" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
            mode === 'login'
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {t('auth.signIn')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          onClick={() => {
            setMode('register');
            setError(null);
          }}
          className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
            mode === 'register'
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {t('auth.createAccount')}
        </button>
      </div>

      {mode === 'register' &&
        isInviteMode &&
        authConfig?.needsBootstrap &&
        !authConfig.bootstrapInviteIssued &&
        !inviteCode && (
          <div className="mb-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3.5 text-xs text-blue-900 dark:text-blue-200 space-y-2">
            <p className="font-medium">First-time setup detected (empty data directory)</p>
            <p className="text-blue-700 dark:text-blue-300">
              Generate your one-time initial invite code to create the first admin account.
            </p>
            <button
              type="button"
              disabled={bootstrapping}
              onClick={() => void handleGenerateBootstrapInvite()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {bootstrapping ? 'Generating...' : 'Generate Initial Invite Code'}
            </button>
          </div>
        )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'register' && (
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="auth-website">Website</label>
            <input
              id="auth-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>
        )}
        {mode === 'register' && isInviteMode && (
          <div>
            <label
              htmlFor="auth-invite"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Invite Code
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="auth-invite"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Paste your invite code"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        )}

        <div>
          <label
            htmlFor="auth-username"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Username
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="your-username"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="auth-password"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {strength && strength.label && (
            <p className={`mt-1 text-xs ${strength.colorClass}`}>{strength.label}</p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 px-3 py-2 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {mode === 'register' && requirePow && (
          <p className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            {t('auth.powNotice')}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
        >
          {verifyingPow
            ? t('auth.verifying')
            : submitting
              ? t('auth.pleaseWait')
              : mode === 'login'
                ? t('auth.signIn')
                : t('auth.createAccount')}
        </button>
      </form>

      <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
        <a
          href="https://github.com/seehase/simple-bookmark-manager"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:underline font-medium"
        >
          {t('auth.githubRepo')}
          <ExternalLink className="w-3 h-3" />
        </a>
        <p>
          simple-bookmark-manager (SBM) v
          {backendVersion !== '...' && backendVersion !== 'offline'
            ? backendVersion
            : __APP_VERSION__}
        </p>
      </div>
    </div>
  );

  if (embedded) {
    return card;
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
      {card}
    </main>
  );
}
