import type {
  Board,
  FontSizeOption,
  IconConfig,
  NewBookmarkPosition,
  SearchEngine,
  SortMode,
  SupportedLocale,
  UserConfig,
} from '@sbm/shared';
import { ALLOWED_LUCIDE_ICONS, isSafeHttpUrl } from '@sbm/shared/constants';
import { Upload, X } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { ApiError, toolsApi } from '../api/client';
import { useI18n } from '../i18n';
import { ItemIcon } from './ItemIcon';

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
  allowUpload = true,
  allowIconUrl = allowUpload,
}: {
  icon: IconConfig;
  onChange: (next: IconConfig) => void;
  allowUpload?: boolean;
  allowIconUrl?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function handleFileUpload(file: File) {
    setUploadError(null);
    if (file.size > 512 * 1024) {
      setUploadError('Icon file must be 512 KB or smaller');
      return;
    }
    setUploading(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsDataURL(file);
      });
      const res = await toolsApi.uploadUserIcon(dataBase64);
      onChange({ type: 'upload', value: res.iconId });
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Icon upload failed');
    } finally {
      setUploading(false);
    }
  }

  const options: { id: IconConfig['type']; label: string }[] = [
    { id: 'auto', label: 'Auto' },
    { id: 'emoji', label: 'Emoji' },
    { id: 'lucide', label: 'Lucide' },
    ...(allowIconUrl ? [{ id: 'url' as const, label: 'Icon URL' }] : []),
    ...(allowUpload ? [{ id: 'upload' as const, label: 'Upload' }] : []),
  ];

  return (
    <div className="space-y-2">
      <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Icon</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setUploadError(null);
              onChange({
                type: opt.id,
                value: opt.id === 'lucide' ? 'bookmark' : opt.id === icon.type ? icon.value : '',
              });
            }}
            className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
              icon.type === opt.id
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {opt.label}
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
      {icon.type === 'url' && (
        <div className="space-y-1">
          <input
            type="url"
            aria-label="Alternative icon URL"
            value={icon.value}
            onChange={(e) => onChange({ type: 'url', value: e.target.value })}
            placeholder="https://example.com/custom-icon.png"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
          />
          <p className="text-[11px] text-slate-400">
            Overrides the cached host icon for your account only.
          </p>
        </div>
      )}
      {icon.type === 'upload' && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading...' : 'Choose Image (PNG, ICO, WebP, JPG, GIF)'}
              <input
                type="file"
                accept=".png,.ico,.gif,.jpg,.jpeg,.webp,image/png,image/x-icon,image/gif,image/jpeg,image/webp"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileUpload(file);
                }}
              />
            </label>
            {icon.value && <ItemIcon icon={icon} title="Custom icon" size={24} />}
          </div>
          <p className="text-[11px] text-slate-400">
            Stored privately in your account (max 512 KB); does not modify the global icon cache.
          </p>
          {uploadError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {uploadError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function BookmarkModal({
  mode,
  initialTitle = '',
  initialUrl = '',
  initialIcon = { type: 'auto', value: '' },
  initialNotes = '',
  initialTags = [],
  allowUpload = true,
  allowIconUrl = allowUpload,
  onFetchTitle,
  onSave,
  onClose,
}: {
  mode: 'add' | 'edit';
  initialTitle?: string;
  initialUrl?: string;
  initialIcon?: IconConfig;
  initialNotes?: string;
  initialTags?: string[];
  allowUpload?: boolean;
  allowIconUrl?: boolean;
  onFetchTitle?: (url: string) => Promise<string | null>;
  onSave: (data: {
    title: string;
    url: string;
    icon: IconConfig;
    notes?: string;
    tags?: string[];
  }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [url, setUrl] = useState(initialUrl);
  const [icon, setIcon] = useState<IconConfig>(initialIcon);
  const [notes, setNotes] = useState(initialNotes);
  const [tagsInput, setTagsInput] = useState(initialTags.join(', '));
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
    const trimmedNotes = notes.trim();
    const parsedTags = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .map((t) => t.slice(0, 30)),
      ),
    ).slice(0, 10);
    onSave({
      title: finalTitle,
      url: trimmedUrl,
      icon,
      notes: trimmedNotes || undefined,
      tags: parsedTags.length > 0 ? parsedTags : undefined,
    });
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

        <IconPickerFields
          icon={icon}
          onChange={setIcon}
          allowUpload={allowUpload}
          allowIconUrl={allowIconUrl}
        />

        <div>
          <label
            htmlFor="bm-tags"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Tags <span className="text-slate-400 font-normal">(optional, comma-separated)</span>
          </label>
          <input
            id="bm-tags"
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="work, docs, homelab"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="bm-notes"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Notes <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            id="bm-notes"
            type="text"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Short description or reminder"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm"
          />
        </div>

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
  allowUpload = true,
  allowIconUrl = allowUpload,
  onSave,
  onClose,
}: {
  mode: 'add' | 'edit';
  initialTitle?: string;
  initialColor?: string;
  initialIcon?: IconConfig;
  allowUpload?: boolean;
  allowIconUrl?: boolean;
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
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Accent Color
          </span>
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

        <IconPickerFields
          icon={icon}
          onChange={setIcon}
          allowUpload={allowUpload}
          allowIconUrl={allowIconUrl}
        />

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

export type SettingsTab = 'appearance' | 'preferences' | 'import-export' | 'invites';

function FontSizeButtons({
  label,
  value,
  onChange,
}: {
  label: string;
  value: FontSizeOption;
  onChange: (next: FontSizeOption) => void;
}) {
  const sizes: { key: FontSizeOption; cls: string; title: string }[] = [
    { key: 'sm', cls: 'text-xs', title: 'Small' },
    { key: 'md', cls: 'text-sm', title: 'Medium' },
    { key: 'lg', cls: 'text-base', title: 'Large' },
  ];
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-slate-600 dark:text-slate-300">{label}</span>
      <fieldset className="flex items-center gap-1 border-0 p-0 m-0" aria-label={label}>
        {sizes.map((s) => (
          <button
            key={s.key}
            type="button"
            title={s.title}
            aria-label={`${label} ${s.title}`}
            aria-pressed={value === s.key}
            onClick={() => onChange(s.key)}
            className={`w-8 h-8 rounded-lg border font-medium cursor-pointer transition-colors ${s.cls} ${
              value === s.key
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Aa
          </button>
        ))}
      </fieldset>
    </div>
  );
}

export function SettingsModal({
  config,
  backendVersion,
  initialTab = 'appearance',
  onSave,
  onClose,
  importExportSection,
  invitesSection,
}: {
  config: UserConfig;
  backendVersion: string;
  initialTab?: SettingsTab;
  onSave: (patch: Partial<UserConfig>) => void;
  onClose: () => void;
  importExportSection?: ReactNode;
  invitesSection?: ReactNode;
}) {
  const { t, locales } = useI18n();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [theme, setTheme] = useState(config.theme);
  const [columnCount, setColumnCount] = useState(config.columnCount);
  const [showListBorders, setShowListBorders] = useState(config.showListBorders);
  const [listTitleSize, setListTitleSize] = useState<FontSizeOption>(config.listTitleSize);
  const [bookmarkTitleSize, setBookmarkTitleSize] = useState<FontSizeOption>(
    config.bookmarkTitleSize,
  );
  const [showQuickLinks, setShowQuickLinks] = useState(config.showQuickLinks);
  const [sortMode, setSortMode] = useState<SortMode>(config.sortMode);
  const [newBookmarkPosition, setNewBookmarkPosition] = useState<NewBookmarkPosition>(
    config.newBookmarkPosition ?? 'top',
  );
  const [language, setLanguage] = useState<SupportedLocale>(config.language ?? 'en');
  const [openLinksInNewTab, setOpenLinksInNewTab] = useState(config.openLinksInNewTab);
  const [defaultBoardMode, setDefaultBoardMode] = useState<UserConfig['defaultBoardMode']>(
    config.defaultBoardMode,
  );
  const [searchEngine, setSearchEngine] = useState<SearchEngine>(config.searchEngine);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave({
      theme,
      columnCount,
      showListBorders,
      listTitleSize,
      bookmarkTitleSize,
      showQuickLinks,
      sortMode,
      newBookmarkPosition,
      language,
      openLinksInNewTab,
      defaultBoardMode,
      searchEngine,
    });
    onClose();
  }

  return (
    <ModalShell title={t('settings.title')} onClose={onClose}>
      <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 mb-4" role="tablist">
        {(
          [
            { id: 'appearance', label: t('settings.tabAppearance') },
            { id: 'preferences', label: t('settings.tabPreferences') },
            { id: 'import-export', label: t('settings.tabImportExport') },
            { id: 'invites', label: t('settings.tabInvites') },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            role="tab"
            aria-selected={tab === tabItem.id}
            onClick={() => setTab(tabItem.id)}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === tabItem.id
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {tab === 'appearance' && (
          <div className="space-y-3.5">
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

            <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <span>List borders</span>
              <input
                type="checkbox"
                checked={showListBorders}
                onChange={(e) => setShowListBorders(e.target.checked)}
                className="rounded border-slate-300"
              />
            </label>

            <FontSizeButtons
              label="List title font size"
              value={listTitleSize}
              onChange={setListTitleSize}
            />

            <FontSizeButtons
              label="Bookmark title font size"
              value={bookmarkTitleSize}
              onChange={setBookmarkTitleSize}
            />

            <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <span>Show quick links on top of all boards</span>
              <input
                type="checkbox"
                checked={showQuickLinks}
                onChange={(e) => setShowQuickLinks(e.target.checked)}
                className="rounded border-slate-300"
              />
            </label>
          </div>
        )}

        {tab === 'preferences' && (
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="set-language"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t('common.language')}
              </label>
              <select
                id="set-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLocale)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
              >
                {locales.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="set-sort"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                {t('settings.sortLinks')}
              </label>
              <select
                id="set-sort"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
              >
                <option value="manual">Manual (Drag &amp; Drop)</option>
                <option value="alpha-asc">Alphabetical (A–Z)</option>
                <option value="alpha-desc">Alphabetical (Z–A)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="set-new-bm-pos"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Add new bookmarks at
              </label>
              <select
                id="set-new-bm-pos"
                value={newBookmarkPosition}
                onChange={(e) => setNewBookmarkPosition(e.target.value as NewBookmarkPosition)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
              >
                <option value="top">Top of list</option>
                <option value="bottom">Bottom of list</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="set-open-in"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Open links in
              </label>
              <select
                id="set-open-in"
                value={openLinksInNewTab ? 'new' : 'current'}
                onChange={(e) => setOpenLinksInNewTab(e.target.value === 'new')}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
              >
                <option value="new">New Tab</option>
                <option value="current">Current Tab</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="set-default-board"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Default startup board
              </label>
              <select
                id="set-default-board"
                value={defaultBoardMode}
                onChange={(e) =>
                  setDefaultBoardMode(e.target.value as UserConfig['defaultBoardMode'])
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
              >
                <option value="last">Last board visited</option>
                <option value="first">First board</option>
              </select>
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
          </div>
        )}

        {tab === 'import-export' && importExportSection}
        {tab === 'invites' && invitesSection}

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
              {tab === 'import-export' || tab === 'invites' ? 'Close' : 'Cancel'}
            </button>
            {tab !== 'import-export' && tab !== 'invites' && (
              <button
                type="submit"
                className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
              >
                Save
              </button>
            )}
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

const GITHUB_REPO_URL = 'https://github.com/seehase/simple-bookmark-manager';

export function AboutModal({
  backendVersion,
  onShowStartPage,
  onClose,
}: {
  backendVersion: string;
  onShowStartPage?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <ModalShell title="About SBM" onClose={onClose}>
      <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            SBM — Simple Bookmark Manager
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Self-hosted visual bookmark manager with multi-board layouts, drag &amp; drop, quick
            links, and local JSON persistence.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Frontend Version</span>
            <span className="font-mono font-medium">v{__APP_VERSION__}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Backend Version</span>
            <span className="font-mono font-medium">v{backendVersion}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Source Code</span>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
            >
              GitHub Repository
            </a>
          </div>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1">
          <p className="font-semibold text-slate-700 dark:text-slate-300">Disclaimer</p>
          <p>
            This software is provided &ldquo;as is&rdquo;, without warranty of any kind, express or
            implied. All bookmarks, icons, and account data are stored locally on your own
            self-hosted instance. External websites linked from your boards are third-party content
            outside the control of SBM.
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          <div>
            {onShowStartPage && (
              <button
                type="button"
                onClick={onShowStartPage}
                className="rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t('topbar.showStartPage')}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export function TransferListModal({
  listTitle,
  boards,
  currentBoardId,
  onTransfer,
  onClose,
}: {
  listTitle: string;
  boards: Board[];
  currentBoardId: string;
  onTransfer: (data: {
    targetBoardId: string;
    mode: 'move' | 'copy';
    targetColumnIndex: number;
  }) => void;
  onClose: () => void;
}) {
  const otherBoards = boards.filter((b) => b.id !== currentBoardId);
  const [mode, setMode] = useState<'move' | 'copy'>(otherBoards.length > 0 ? 'move' : 'copy');
  const availableBoards = mode === 'move' ? otherBoards : boards;
  const [targetBoardId, setTargetBoardId] = useState(
    availableBoards[0]?.id ?? boards[0]?.id ?? currentBoardId,
  );
  const [targetColumnIndex, setTargetColumnIndex] = useState(0);

  const selectedBoard =
    availableBoards.find((b) => b.id === targetBoardId) ?? availableBoards[0] ?? boards[0];
  const columnCount = Math.max(1, selectedBoard?.columns.length ?? 1);

  function handleModeChange(nextMode: 'move' | 'copy') {
    setMode(nextMode);
    const nextOptions = nextMode === 'move' ? otherBoards : boards;
    if (!nextOptions.some((b) => b.id === targetBoardId) && nextOptions[0]) {
      setTargetBoardId(nextOptions[0].id);
      setTargetColumnIndex(0);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedBoard) return;
    onTransfer({
      targetBoardId: selectedBoard.id,
      mode,
      targetColumnIndex: Math.min(targetColumnIndex, columnCount - 1),
    });
  }

  return (
    <ModalShell title={`Move or Copy "${listTitle}"`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
            Action
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={otherBoards.length === 0}
              onClick={() => handleModeChange('move')}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                mode === 'move'
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              Move to Board
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('copy')}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'copy'
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              Copy to Board
            </button>
          </div>
          {otherBoards.length === 0 && (
            <p className="mt-1 text-[11px] text-slate-400">
              Create another board tab to move lists between boards. You can still copy this list on
              the current board.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="transfer-board-select"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Target Board
          </label>
          <select
            id="transfer-board-select"
            value={selectedBoard?.id ?? ''}
            onChange={(e) => {
              setTargetBoardId(e.target.value);
              setTargetColumnIndex(0);
            }}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          >
            {availableBoards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.title}
                {b.id === currentBoardId ? ' (current)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="transfer-column-select"
            className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
          >
            Target Column
          </label>
          <select
            id="transfer-column-select"
            value={Math.min(targetColumnIndex, columnCount - 1)}
            onChange={(e) => setTargetColumnIndex(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
          >
            {Array.from({ length: columnCount }, (_, idx) => (
              <option key={idx} value={idx}>
                Column {idx + 1}
              </option>
            ))}
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedBoard}
            className="rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            {mode === 'move' ? 'Move List' : 'Copy List'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ConfirmDeleteModal({
  title,
  description,
  confirmLabel = 'Move to Trash',
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ModalShell title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">{description}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          You can restore deleted boards and lists later from <strong>User Menu → Trash</strong>.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
