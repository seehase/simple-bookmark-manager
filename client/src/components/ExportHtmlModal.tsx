import { useState } from 'react';
import { Download, FileCode2, X } from 'lucide-react';
import type { Board, UserConfig } from '@sbm/shared';
import { useI18n } from '../i18n';

export interface ExportHtmlModalProps {
  boards: Board[];
  initialBoardId: string;
  config: UserConfig;
  onClose: () => void;
}

function buildStaticHtmlExportUrl(params: {
  boardId: string;
  theme: 'light' | 'dark' | 'system';
  quickLinks: boolean;
  search: boolean;
  embedIcons: boolean;
  newTab: boolean;
}): string {
  const qs = new URLSearchParams({
    boardId: params.boardId,
    theme: params.theme,
    quickLinks: String(params.quickLinks),
    search: String(params.search),
    embedIcons: String(params.embedIcons),
    newTab: String(params.newTab),
  });
  return `/api/export/static-html?${qs.toString()}`;
}

export function ExportHtmlModal({ boards, initialBoardId, config, onClose }: ExportHtmlModalProps) {
  const { t } = useI18n();
  const [boardId, setBoardId] = useState(initialBoardId || boards[0]?.id || 'all');
  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(config.theme);
  const [quickLinks, setQuickLinks] = useState(config.showQuickLinks);
  const [search, setSearch] = useState(true);
  const [embedIcons, setEmbedIcons] = useState(true);
  const [newTab, setNewTab] = useState(config.openLinksInNewTab);

  const downloadUrl = buildStaticHtmlExportUrl({
    boardId,
    theme,
    quickLinks,
    search,
    embedIcons,
    newTab,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Offline Start Page"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">{t('exportHtml.title')}</h2>
          </div>
          <button
            type="button"
            aria-label="Close export dialog"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {t('exportHtml.description')}
        </p>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="export-board"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              {t('exportHtml.scope')}
            </label>
            <select
              id="export-board"
              value={boardId}
              onChange={(e) => setBoardId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {t('exportHtml.boardPrefix', { title: b.title })}
                </option>
              ))}
              {boards.length > 1 && (
                <option value="all">{t('exportHtml.allBoards', { count: boards.length })}</option>
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="export-theme"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              {t('exportHtml.theme')}
            </label>
            <select
              id="export-theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'system')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm"
            >
              <option value="system">{t('exportHtml.themeAuto')}</option>
              <option value="light">{t('settings.themeLight')}</option>
              <option value="dark">{t('settings.themeDark')}</option>
            </select>
          </div>

          <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>{t('exportHtml.includeQuickLinks')}</span>
            <input
              type="checkbox"
              checked={quickLinks}
              onChange={(e) => setQuickLinks(e.target.checked)}
              className="rounded border-slate-300"
            />
          </label>

          <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>{t('exportHtml.includeSearch')}</span>
            <input
              type="checkbox"
              checked={search}
              onChange={(e) => setSearch(e.target.checked)}
              className="rounded border-slate-300"
            />
          </label>

          <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>{t('exportHtml.embedIcons')}</span>
            <input
              type="checkbox"
              checked={embedIcons}
              onChange={(e) => setEmbedIcons(e.target.checked)}
              className="rounded border-slate-300"
            />
          </label>

          <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>{t('exportHtml.openNewTab')}</span>
            <input
              type="checkbox"
              checked={newTab}
              onChange={(e) => setNewTab(e.target.checked)}
              className="rounded border-slate-300"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-sm cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <a
            href={downloadUrl}
            onClick={() => onClose()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-sm font-medium"
          >
            <Download className="w-4 h-4" />
            {t('exportHtml.download')}
          </a>
        </div>
      </div>
    </div>
  );
}
