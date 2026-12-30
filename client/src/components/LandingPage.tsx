import type { SupportedLocale, UserPublic } from '@sbm/shared';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FlaskConical,
  FolderKanban,
  Globe,
  Link2Off,
  Lock,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { type LegalPageSummary, legalApi } from '../api/client';
import { useI18n } from '../i18n';
import { AuthView } from './AuthView';

const DemoWorkspace = lazy(() =>
  import('./DemoWorkspace').then((m) => ({ default: m.DemoWorkspace })),
);
const HelpDocsModal = lazy(() =>
  import('./HelpDocsModal').then((m) => ({ default: m.HelpDocsModal })),
);
const LegalModal = lazy(() => import('./LegalModal').then((m) => ({ default: m.LegalModal })));

interface LandingPageProps {
  onAuthenticated: (user: UserPublic) => void;
  backendVersion: string;
  currentUser?: UserPublic | null;
  onBackToBookmarks?: () => void;
}

const FEATURES = [
  {
    icon: FolderKanban,
    title: 'Multi-Board Drag & Drop',
    description:
      'Organize bookmarks into colored, collapsible lists across customizable boards. Drag links between lists, onto Quick Links, or move lists across tabs.',
  },
  {
    icon: Search,
    title: 'Instant Cross-Board Search',
    description:
      'Filter by title, URL, notes, or #tags in real time—with instant matches surfaced from other boards too.',
  },
  {
    icon: Lock,
    title: 'Private & Self-Hosted',
    description:
      'Simple JSON storage per user with Docker Compose, invite-only registration, Argon2id password hashing, and zero third-party tracking.',
  },
  {
    icon: Upload,
    title: 'Browser Import & JSON Backup',
    description:
      'Import existing bookmarks from Chrome, Firefox, or HTML exports in seconds, and export your full workspace as portable JSON anytime.',
  },
  {
    icon: Link2Off,
    title: 'Broken Link Checker & Cached Icons',
    description:
      'Detect dead URLs with one click, benefit from shared favicon caching across users, or override icons privately per account.',
  },
  {
    icon: Trash2,
    title: 'Trash & Drag-to-Restore',
    description:
      'Deleted bookmarks, lists, and boards land safely in Trash—restore them with one click or drag them right back onto your board.',
  },
];

export function LandingPage({
  onAuthenticated,
  backendVersion,
  currentUser = null,
  onBackToBookmarks,
}: LandingPageProps) {
  const { locale, setLocale, t, locales } = useI18n();
  const [showDemo, setShowDemo] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [legalPages, setLegalPages] = useState<LegalPageSummary[]>([]);
  const [activeLegalSlug, setActiveLegalSlug] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    legalApi
      .list(locale)
      .then((res) => {
        if (active && Array.isArray(res.pages)) {
          setLegalPages(res.pages);
        }
      })
      .catch(() => {
        // Optional legal pages not configured
      });
    return () => {
      active = false;
    };
  }, [locale]);

  if (showDemo) {
    return (
      <Suspense
        fallback={
          <main className="min-h-screen flex items-center justify-center p-6">
            <p className="text-sm text-slate-600 dark:text-slate-400">Loading demo...</p>
          </main>
        }
      >
        <DemoWorkspace onExitDemo={() => setShowDemo(false)} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-xl bg-blue-600 text-white shadow-xs">
              <Bookmark className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-base tracking-tight">SBM</span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 ml-2">
                Simple Bookmark Manager
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900">
              <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                aria-label={t('common.language')}
                value={locale}
                onChange={(e) => setLocale(e.target.value as SupportedLocale)}
                className="bg-transparent text-xs font-medium focus:outline-none cursor-pointer"
              >
                {locales.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.nativeLabel}
                  </option>
                ))}
              </select>
            </label>
            {currentUser && onBackToBookmarks ? (
              <button
                type="button"
                onClick={onBackToBookmarks}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t('landing.backToBookmarks')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowDemo(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5" />
                {t('landing.tryDemo')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setDocsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {t('common.docs')}
            </button>
            <a
              href="https://github.com/seehase/simple-bookmark-manager"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t('common.github')}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </header>

      {/* Hero + Auth */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14 lg:pt-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Pitch */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/50 px-3 py-1 text-xs font-medium text-blue-700 dark:text-blue-300">
                <Sparkles className="w-3.5 h-3.5" />
                {t('landing.badge')}
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight text-slate-900 dark:text-white">
                {t('landing.headline')}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {t('landing.subheadline')}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowDemo(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <FlaskConical className="w-4 h-4" />
                  {t('landing.launchDemo')}
                </button>
                <a
                  href="https://github.com/seehase/simple-bookmark-manager"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-5 py-2.5 text-sm font-semibold transition-colors"
                >
                  {t('landing.viewGithub')}
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              <ul className="grid grid-cols-2 sm:grid-cols-2 gap-2.5 pt-2 text-xs text-slate-600 dark:text-slate-400">
                {(
                  [
                    'landing.bullet1',
                    'landing.bullet2',
                    'landing.bullet3',
                    'landing.bullet4',
                  ] as const
                ).map((key) => (
                  <li key={key} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>{t(key)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Right Auth / Signed-In Card */}
            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              {currentUser && onBackToBookmarks ? (
                <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm text-center space-y-5">
                  <div className="inline-flex p-3 rounded-2xl bg-blue-600 text-white shadow-xs">
                    <Bookmark className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold">
                      {t('landing.signedInAs', { username: currentUser.username })}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('auth.description')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onBackToBookmarks}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {t('landing.openMyBookmarks')}
                  </button>
                </div>
              ) : (
                <AuthView
                  embedded
                  onAuthenticated={onAuthenticated}
                  backendVersion={backendVersion}
                />
              )}
            </div>
          </div>
        </section>

        {/* Visual Board Preview */}
        <section className="border-y border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 py-12">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="text-center max-w-2xl mx-auto space-y-2">
              <h2 className="text-2xl font-bold tracking-tight">See SBM in Action</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                A fast, clutter-free start page with light &amp; dark themes, customizable column
                grids, and instant search.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2 sm:p-3 shadow-lg overflow-hidden">
              <div className="flex items-center gap-1.5 px-2 pb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <span className="ml-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  sbm — Simple Bookmark Manager
                </span>
              </div>
              <picture>
                <source
                  type="image/webp"
                  srcSet="/example-800.webp 800w, /example-1100.webp 1100w, /example.webp 1414w"
                  sizes="(max-width: 768px) 100vw, 1080px"
                />
                <img
                  src="/example.png"
                  alt="Screenshot of Simple Bookmark Manager board with categorized lists and quick links"
                  width={1414}
                  height={781}
                  decoding="async"
                  className="w-full h-auto rounded-xl border border-slate-200 dark:border-slate-800"
                />
              </picture>
            </div>

            <div className="text-center">
              <button
                type="button"
                onClick={() => setShowDemo(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
              >
                <FlaskConical className="w-4 h-4" />
                Try this board yourself in the Interactive Demo
              </button>
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-8">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="text-2xl font-bold tracking-tight">Built for Everyday Speed</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Everything you need to curate your web—without bloat, subscriptions, or vendor
              lock-in.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <article className="rounded-2xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/40 dark:bg-blue-950/20 p-5 shadow-2xs space-y-2.5">
              <div className="inline-flex p-2 rounded-xl bg-blue-600 text-white">
                <FileCode2 className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-semibold">{t('landing.offlineTitle')}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('landing.offlineDesc')}
              </p>
            </article>
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <article
                  key={feat.title}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-2.5"
                >
                  <div className="inline-flex p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm font-semibold">{feat.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {feat.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 py-4 px-4 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
        <p>{t('landing.footer')}</p>
        {legalPages.length > 0 && (
          <div className="flex items-center justify-center gap-4">
            {legalPages.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => setActiveLegalSlug(p.slug)}
                className="hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
              >
                {p.title}
              </button>
            ))}
          </div>
        )}
      </footer>

      <Suspense fallback={null}>
        {docsOpen && <HelpDocsModal onClose={() => setDocsOpen(false)} />}
        {activeLegalSlug && (
          <LegalModal
            slug={activeLegalSlug}
            onSelectSlug={setActiveLegalSlug}
            onClose={() => setActiveLegalSlug(null)}
          />
        )}
      </Suspense>
    </div>
  );
}
