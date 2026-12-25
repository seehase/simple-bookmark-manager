import { useState, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import {
  ALLOWED_LUCIDE_ICONS,
  isSafeHttpUrl,
  type IconConfig,
  type SearchEngine,
  type UserConfig,
} from '@sbm/shared';

const COLOR_SWATCHES = [
  '#3b82f6',
  '#10b981',
  '#ef4444',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#64748b',
];

const SEARCH_PRESETS: SearchEngine[] = [
  { name: 'DuckDuckGo', urlTemplate: 'https://duckduckgo.com/?q=%s' },
  { name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s' },
  { name: 'Kagi', urlTemplate: 'https://kagi.com/search?q=%s' },
  { name: 'Startpage', urlTemplate: 'https://www.startpage.com/sp/search?query=%s' },
];

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function IconPickerFields({
  icon,
  onChange,
}: {
  icon: IconConfig;
  onChange: (next: IconConfig) => void;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">Icon</label>
      <div className="flex gap-2">
        {(['auto', 'emoji', 'lucide'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange({ type: t, value: t === 'lucide' ? 'bookmark' : '' })}
            className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer capitalize ${
              icon.type === t
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {icon.type === 'emoji' && (
        <input
          type="text"
          maxLength={8}
          value={icon.value}
          onChange={(e) => onChange({ type: 'emoji', value: e.target.value })}
          placeholder="e.g. 🚀 or 🖥️"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
        />
      )}
      {icon.type === 'lucide' && (
        <select
          aria-label="Lucide icon"
          value={icon.value || 'bookmark'}
          onChange={(e) => onChange({ type: 'lucide', value: e.target.value })}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
        >
          {ALLOWED_LUCIDE_ICONS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function BookmarkModal({
  mode,
  initialTitle = '',
  initialUrl = '',
  initialIcon = { type: 'auto', value: '' },
  onFetchTitle,
  onSave,
  onClose,
}: {
  mode: 'add' | 'edit';
  initialTitle?: string;
  initialUrl?: string;
  initialIcon?: IconConfig;
  onFetchTitle?: (url: string) => Promise<string | null>;
  onSave: (data: { title: string; url: string; icon: IconConfig }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [url, setUrl] = useState(initialUrl);
  const [icon, setIcon] = useState<IconConfig>(initialIcon);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!isSafeHttpUrl(trimmedUrl)) {
      setError('URL must start with http:// or https://');
      return;
    }
    const finalTitle = title.trim() || new URL(trimmedUrl).hostname;
    onSave({ title: finalTitle, url: trimmedUrl, icon });
  }

  async function handleFetchTitle() {
    if (!onFetchTitle || !isSafeHttpUrl(url.trim())) {
      setError('Enter a valid http:// or https:// URL first');
      return;
    }
    setError(null);
    setFetching(true);
    try {
      const fetched = await onFetchTitle(url.trim());
      if (fetched) setTitle(fetched);
    } finally {
      setFetching(false);
    }
  }

  return (
    <ModalShell title={mode === 'add' ? 'Add Bookmark' : 'Edit Bookmark'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="bm-url"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            URL
          </label>
          <div className="flex gap-2">
            <input
              id="bm-url"
              type="url"
              required
              autoFocus
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            />
            {onFetchTitle && (
              <button
                type="button"
                disabled={fetching}
                onClick={handleFetchTitle}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {fetching ? '...' : 'Fetch Title'}
              </button>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="bm-title"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Title
          </label>
          <input
            id="bm-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Site name"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          />
        </div>

        <IconPickerFields icon={icon} onChange={setIcon} />

        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ListModal({
  mode,
  initialTitle = '',
  initialColor = '#3b82f6',
  initialIcon = { type: 'auto', value: '' },
  onSave,
  onClose,
}: {
  mode: 'add' | 'edit';
  initialTitle?: string;
  initialColor?: string;
  initialIcon?: IconConfig;
  onSave: (data: { title: string; color: string; icon: IconConfig }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [color, setColor] = useState(initialColor);
  const [icon, setIcon] = useState<IconConfig>(initialIcon);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({ title: title.trim(), color, icon });
  }

  return (
    <ModalShell title={mode === 'add' ? 'New List' : 'Edit List'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="list-title"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            List Title
          </label>
          <input
            id="list-title"
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Development"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Accent Color
          </label>
          <div className="flex flex-wrap gap-2">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Color ${swatch}`}
                onClick={() => setColor(swatch)}
                className={`w-7 h-7 rounded-full cursor-pointer transition-transform ${
                  color === swatch
                    ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110'
                    : ''
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>

        <IconPickerFields icon={icon} onChange={setIcon} />

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function BoardModal({
  mode,
  initialTitle = '',
  onSave,
  onClose,
}: {
  mode: 'add' | 'edit';
  initialTitle?: string;
  onSave: (title: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onSave(title.trim());
  }

  return (
    <ModalShell title={mode === 'add' ? 'New Board' : 'Rename Board'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="board-title"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Board Name
          </label>
          <input
            id="board-title"
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Work or Homelab"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            Save
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function SettingsModal({
  config,
  backendVersion,
  onSave,
  onClose,
  extraSection,
}: {
  config: UserConfig;
  backendVersion: string;
  onSave: (patch: Partial<UserConfig>) => void;
  onClose: () => void;
  extraSection?: ReactNode;
}) {
  const [theme, setTheme] = useState(config.theme);
  const [columnCount, setColumnCount] = useState(config.columnCount);
  const [openLinksInNewTab, setOpenLinksInNewTab] = useState(config.openLinksInNewTab);
  const [searchEngine, setSearchEngine] = useState<SearchEngine>(config.searchEngine);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave({ theme, columnCount, openLinksInNewTab, searchEngine });
    onClose();
  }

  return (
    <ModalShell title="Settings" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="set-theme"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Theme
            </label>
            <select
              id="set-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as UserConfig['theme'])}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="set-cols"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Desktop Columns
            </label>
            <select
              id="set-cols"
              value={columnCount}
              onChange={(e) => setColumnCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Column' : 'Columns'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="set-search"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Web Search Engine
          </label>
          <select
            id="set-search"
            value={searchEngine.name}
            onChange={(e) => {
              const preset = SEARCH_PRESETS.find((p) => p.name === e.target.value);
              if (preset) setSearchEngine(preset);
            }}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
          >
            {SEARCH_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={openLinksInNewTab}
            onChange={(e) => setOpenLinksInNewTab(e.target.checked)}
            className="rounded border-slate-300"
          />
          Open bookmarks in a new tab
        </label>

        {extraSection}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            Frontend v{__APP_VERSION__} · Backend v{backendVersion}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}
