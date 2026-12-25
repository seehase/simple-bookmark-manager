import type { FormEvent, RefObject } from 'react';
import {
  Bookmark,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { Board, QuickLink, UserConfig } from '@sbm/shared';
import { ItemIcon } from './ItemIcon';

interface TopBarProps {
  username: string;
  config: UserConfig;
  activeBoard: Board;
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onSearchChange: (q: string) => void;
  onSearchSubmit: () => void;
  onSelectBoard: (boardId: string) => void;
  onAddBoard: () => void;
  onRenameBoard: (board: Board) => void;
  onDeleteBoard: (board: Board) => void;
  onAddQuickLink: () => void;
  onEditQuickLink: (ql: QuickLink) => void;
  onDeleteQuickLink: (ql: QuickLink) => void;
  onAddList: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function TopBar({
  username,
  config,
  activeBoard,
  searchQuery,
  searchInputRef,
  onSearchChange,
  onSearchSubmit,
  onSelectBoard,
  onAddBoard,
  onRenameBoard,
  onDeleteBoard,
  onAddQuickLink,
  onEditQuickLink,
  onDeleteQuickLink,
  onAddList,
  onToggleTheme,
  onOpenSettings,
  onLogout,
}: TopBarProps) {
  const linkTarget = config.openLinksInNewTab ? '_blank' : '_self';

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    onSearchSubmit();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
      {/* Row 1: Brand + Board Tabs + Search + Actions */}
      <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <div className="p-1.5 rounded-lg bg-blue-600 text-white">
            <Bookmark className="w-4 h-4" />
          </div>
          <span className="font-bold tracking-tight text-sm hidden sm:inline">SBM</span>
        </div>

        {/* Board Tabs */}
        <nav aria-label="Boards" className="flex items-center gap-1 overflow-x-auto">
          {config.boards.map((board) => {
            const isActive = board.id === activeBoard.id;
            return (
              <div
                key={board.id}
                className={`group inline-flex items-center rounded-lg text-xs font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectBoard(board.id)}
                  className="px-2.5 py-1.5 cursor-pointer"
                >
                  {board.title}
                </button>
                {isActive && (
                  <span className="inline-flex items-center pr-1 gap-0.5">
                    <button
                      type="button"
                      aria-label={`Rename board ${board.title}`}
                      onClick={() => onRenameBoard(board)}
                      className="p-0.5 rounded hover:bg-blue-100 dark:hover:bg-blue-900 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {config.boards.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete board ${board.title}`}
                        onClick={() => onDeleteBoard(board)}
                        className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-900/50 text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                )}
              </div>
            );
          })}
          <button
            type="button"
            aria-label="New board"
            onClick={onAddBoard}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="New Board"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </nav>

        {/* Unified Search */}
        <form onSubmit={handleFormSubmit} className="flex-1 min-w-[200px] max-w-md mx-auto">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="Search bookmarks or web"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={`Filter bookmarks or search ${config.searchEngine.name} (/)`}
              className="w-full pl-9 pr-8 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </form>

        {/* Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onAddList}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New List
          </button>
          <button
            type="button"
            aria-label="Toggle theme"
            onClick={onToggleTheme}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Toggle Light/Dark theme"
          >
            {config.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            aria-label="Settings"
            onClick={onOpenSettings}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Sign out"
            onClick={onLogout}
            className="inline-flex items-center gap-1 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs cursor-pointer"
            title={`Sign out (${username})`}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Row 2: Quick-Links Strip */}
      <div className="border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40">
        <div className="max-w-[1600px] mx-auto px-4 py-1.5 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
            Quick Links
          </span>
          {config.quickLinks.map((ql) => (
            <div
              key={ql.id}
              className="group inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs shrink-0 hover:border-blue-400 transition-colors"
            >
              <a
                href={ql.url}
                target={linkTarget}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
              >
                <ItemIcon icon={ql.icon} title={ql.title} url={ql.url} size={14} />
                <span className="max-w-[120px] truncate">{ql.title}</span>
              </a>
              <span className="hidden group-hover:inline-flex items-center gap-0.5 ml-0.5">
                <button
                  type="button"
                  aria-label={`Edit quick link ${ql.title}`}
                  onClick={() => onEditQuickLink(ql)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete quick link ${ql.title}`}
                  onClick={() => onDeleteQuickLink(ql)}
                  className="text-slate-400 hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </span>
            </div>
          ))}
          <button
            type="button"
            onClick={onAddQuickLink}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-500 hover:text-blue-600 hover:border-blue-400 shrink-0 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Add
          </button>
        </div>
      </div>
    </header>
  );
}
