import { Scale, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { legalApi } from '../api/client';
import { useI18n } from '../i18n';
import { SafeMarkdownView } from './HelpDocsModal';

export function LegalModal({
  slug,
  onSelectSlug,
  onClose,
}: {
  slug: string;
  onSelectSlug?: (nextSlug: string) => void;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [title, setTitle] = useState(slug === 'impressum' ? 'Impressum' : 'Privacy / Datenschutz');
  const [content, setContent] = useState('');
  const requestKey = `${slug}:${locale}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    legalApi
      .get(slug, locale)
      .then((res) => {
        if (!active) return;
        setTitle(res.title);
        setContent(res.content);
        setError(null);
      })
      .catch(() => {
        if (active) setError(t('legal.error'));
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [slug, locale, requestKey, t]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[82vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">{title}</h2>
          </div>
          <button
            type="button"
            aria-label="Close legal notice"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <p className="text-xs text-slate-500 py-8 text-center">Loading...</p>
          ) : error ? (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : (
            <SafeMarkdownView
              content={content}
              onSelectDoc={(next) => {
                if (onSelectSlug && (next === 'impressum' || next === 'privacy')) {
                  onSelectSlug(next);
                }
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
