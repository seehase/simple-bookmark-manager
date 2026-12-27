import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  Download,
  Home,
  Info,
  Link2Off,
  LogOut,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import type { Board, QuickLink, UserConfig } from '@sbm/shared';
import { QL_DROPZONE_DND_ID, makeBoardDndId, makeQuickLinkDndId } from '../utils/dndHelpers';
import { useI18n } from '../i18n';
import { ItemIcon } from './ItemIcon';
import type { SettingsTab } from './Modals';

interface TopBarProps {
  username: string;
  isAdmin?: boolean;
  config: UserConfig;
  activeBoard: Board;
  searchQuery: string;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onSearchChange: (q: string) => void;
  onSearchSubmit: () => void;
  onSelectBoard: (boardId: string) => void;
  onAddBoard: () => void;
  onRenameBoard: (board: Board) => void;
  onExportBoardHtml?: (board: Board) => void;
  onDeleteBoard: (board: Board) => void;
  onAddQuickLink: () => void;
  onEditQuickLink: (ql: QuickLink) => void;
  onDeleteQuickLink: (ql: QuickLink) => void;
  onAddList: () => void;
  onToggleTheme: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  onOpenTrash: () => void;
  trashCount?: number;
  trashOpen?: boolean;
  onFindBrokenLinks: () => void;
  checkingBrokenLinks?: boolean;
  onManageUsers: () => void;
  onRefreshIconCache: () => void;
  onOpenHelp: () => void;
  onShowStartPage?: () => void;
  onOpenAbout: () => void;
  onLogout: () => void;
  faviconVersion?: number;
  isDraggingBookmark?: boolean;
  brokenUrls?: Set<string>;
}

function SortableBoardTab({
  board,
  isActive,
  canDelete,
  onSelect,
  onRename,
  onExportHtml,
  onDelete,
}: {
  board: Board;
  isActive: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onRename: () => void;
  onExportHtml?: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } =
    useSortable({
      id: makeBoardDndId(board.id),
    });

  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  function toggleMenu() {
    setMenuOpen((prev) => {
      const next = !prev;
      if (next && btnRef.current) {
        const rect = btnRef.current.getBoundingClientRect();
        setMenuPos({ top: rect.bottom + 4, left: rect.left });
      }
      return next;
    });
  }

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group inline-flex items-center rounded-lg text-xs font-medium transition-colors shrink-0 ${
        isOver && !isActive
          ? 'ring-2 ring-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400'
          : isActive
            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        title="Click to switch, drag to reorder"
        className="pl-2.5 pr-1.5 py-1.5 cursor-grab active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        {board.title}
      </button>
      <div className="relative pr-1" ref={menuRef}>
        <button
          ref={btnRef}
          type="button"
          aria-label={`Board actions for ${board.title}`}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={toggleMenu}
          title="Board actions"
          className={`p-0.5 rounded hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-opacity cursor-pointer ${
            menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
        >
          <MoreHorizontal className="w-3.5 h-3.5" />
        </button>
        {menuOpen && (
          <div
            role="menu"
            style={
              menuPos ? { position: 'fixed', top: menuPos.top, left: menuPos.left } : undefined
            }
            className="w-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-50"
          >
            <button
              type="button"
              role="menuitem"
              aria-label={`Rename board ${board.title}`}
              onClick={() => {
                setMenuOpen(false);
                onRename();
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Pencil className="w-3 h-3 text-slate-400" />
              {t('common.rename')}
            </button>
            {onExportHtml && (
              <button
                type="button"
                role="menuitem"
                aria-label={`Export board ${board.title} as offline HTML`}
                onClick={() => {
                  setMenuOpen(false);
                  onExportHtml();
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3 h-3 text-slate-400" />
                {t('topbar.exportHtml')}
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                role="menuitem"
                aria-label={`Delete board ${board.title}`}
                onClick={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                {t('common.delete')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SortableQuickLinkPill({
  ql,
  linkTarget,
  dndDisabled,
  faviconVersion,
  isBroken = false,
  onEdit,
  onDelete,
}: {
  ql: QuickLink;
  linkTarget: '_blank' | '_self';
  dndDisabled: boolean;
  faviconVersion: number;
  isBroken?: boolean;
  onEdit: (ql: QuickLink) => void;
  onDelete: (ql: QuickLink) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: makeQuickLinkDndId(ql.id),
    disabled: dndDisabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(dndDisabled ? {} : attributes)}
      {...(dndDisabled ? {} : listeners)}
      className={`group inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs shrink-0 hover:border-blue-400 transition-colors ${
        dndDisabled ? '' : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      <a
        href={ql.url}
        target={linkTarget}
        rel="noopener noreferrer"
        title={isBroken ? `[Broken link] ${ql.url}` : ql.url}
        className={`inline-flex items-center gap-1.5 font-medium ${
          isBroken
            ? 'text-red-500/80 dark:text-red-400/80 line-through'
            : 'text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400'
        }`}
      >
        <ItemIcon
          icon={ql.icon}
          title={ql.title}
          url={ql.url}
          size={14}
          cacheVersion={faviconVersion}
        />
        <span className="max-w-[120px] truncate">{ql.title}</span>
      </a>
      <span className="hidden group-hover:inline-flex items-center gap-0.5 ml-0.5">
        <button
          type="button"
          aria-label={`Edit quick link ${ql.title}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onEdit(ql)}
          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
        <button
          type="button"
          aria-label={`Delete quick link ${ql.title}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDelete(ql)}
          className="text-slate-400 hover:text-red-500 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </span>
    </div>
  );
}

export function TopBar({
  username,
  isAdmin = false,
  config,
  activeBoard,
  searchQuery,
  searchInputRef,
  onSearchChange,
  onSearchSubmit,
  onSelectBoard,
  onAddBoard,
  onRenameBoard,
  onExportBoardHtml,
  onDeleteBoard,
  onAddQuickLink,
  onEditQuickLink,
  onDeleteQuickLink,
  onAddList,
  onToggleTheme,
  onOpenSettings,
  onOpenTrash,
  trashCount = 0,
  trashOpen = false,
  onFindBrokenLinks,
  checkingBrokenLinks = false,
  onManageUsers,
  onRefreshIconCache,
  onOpenHelp,
  onShowStartPage,
  onOpenAbout,
  onLogout,
  faviconVersion = 0,
  isDraggingBookmark = false,
  brokenUrls,
}: TopBarProps) {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const linkTarget = config.openLinksInNewTab ? '_blank' : '_self';
  const { setNodeRef: setQlDropRef, isOver: isOverQlZone } = useDroppable({
    id: QL_DROPZONE_DND_ID,
  });

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [menuOpen]);

  const displayedQuickLinks = useMemo(() => {
    if (config.sortMode === 'alpha-asc') {
      return [...config.quickLinks].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (config.sortMode === 'alpha-desc') {
      return [...config.quickLinks].sort((a, b) => b.title.localeCompare(a.title));
    }
    return config.quickLinks;
  }, [config.quickLinks, config.sortMode]);

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    onSearchSubmit();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
      {/* Row 1: Brand + Board Tabs + Search + Actions + User Menu */}
      <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onOpenAbout}
          title={`About SBM v${__APP_VERSION__}`}
          aria-label="About SBM"
          className="flex items-center gap-2 shrink-0 rounded-lg hover:opacity-85 transition-opacity cursor-pointer"
        >
          <div className="p-1.5 rounded-lg bg-blue-600 text-white">
            <Bookmark className="w-4 h-4" />
          </div>
          <span className="font-bold tracking-tight text-sm hidden sm:inline">SBM</span>
        </button>

        {/* Board Tabs (drag-and-drop reorderable & drop target for moving lists) */}
        <nav aria-label="Boards" className="flex items-center gap-1 overflow-x-auto">
          <SortableContext
            items={config.boards.map((b) => makeBoardDndId(b.id))}
            strategy={horizontalListSortingStrategy}
          >
            {config.boards.map((board) => (
              <SortableBoardTab
                key={board.id}
                board={board}
                isActive={board.id === activeBoard.id}
                canDelete={config.boards.length > 1}
                onSelect={() => onSelectBoard(board.id)}
                onRename={() => onRenameBoard(board)}
                onExportHtml={onExportBoardHtml ? () => onExportBoardHtml(board) : undefined}
                onDelete={() => onDeleteBoard(board)}
              />
            ))}
          </SortableContext>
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

        {/* Actions & User Menu */}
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
            aria-label="Open Trash"
            onClick={onOpenTrash}
            title="Trash (restore deleted bookmarks, lists & boards)"
            className={`relative p-1.5 rounded-lg border cursor-pointer transition-colors ${
              trashOpen
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            {trashCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold inline-flex items-center justify-center leading-none">
                {trashCount > 99 ? '99+' : trashCount}
              </span>
            )}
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

          {/* User Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="User menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-slate-500" />
              <span className="max-w-[90px] truncate hidden sm:inline">{username}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-40"
              >
                <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-semibold truncate">{username}</p>
                  <p className="text-[11px] text-slate-400">Account &amp; Workspace</p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSettings('appearance');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5 text-slate-400" />
                  {t('topbar.settings')}
                </button>
                {onExportBoardHtml && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onExportBoardHtml(activeBoard);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400" />
                    {t('settings.exportOffline')}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={checkingBrokenLinks}
                  onClick={() => {
                    setMenuOpen(false);
                    onFindBrokenLinks();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <Link2Off className="w-3.5 h-3.5 text-slate-400" />
                  {checkingBrokenLinks ? t('topbar.checkingLinks') : t('topbar.findBrokenLinks')}
                </button>
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onManageUsers();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {t('topbar.manageUsers')}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onRefreshIconCache();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                      {t('topbar.refreshIconCache')}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenHelp();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                  {t('topbar.helpDocs')}
                </button>
                {onShowStartPage && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onShowStartPage();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Home className="w-3.5 h-3.5 text-slate-400" />
                    {t('topbar.showStartPage')}
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAbout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5 text-slate-400" />
                  About &amp; Disclaimer
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Draggable Quick-Links Strip (also droppable to pin bookmarks!) */}
      {config.showQuickLinks && (
        <div
          ref={setQlDropRef}
          className={`border-t border-slate-100 dark:border-slate-800/80 transition-colors ${
            isOverQlZone && isDraggingBookmark
              ? 'bg-blue-50 dark:bg-blue-950/50 ring-2 ring-inset ring-blue-500'
              : isDraggingBookmark
                ? 'bg-blue-50/40 dark:bg-blue-950/20'
                : 'bg-slate-50/70 dark:bg-slate-950/40'
          }`}
        >
          <div className="max-w-[1600px] mx-auto px-4 py-1.5 flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
              {isDraggingBookmark ? 'Drop to pin' : 'Quick Links'}
            </span>
            <SortableContext
              items={displayedQuickLinks.map((ql) => makeQuickLinkDndId(ql.id))}
              strategy={horizontalListSortingStrategy}
            >
              {displayedQuickLinks.map((ql) => (
                <SortableQuickLinkPill
                  key={ql.id}
                  ql={ql}
                  linkTarget={linkTarget}
                  dndDisabled={config.sortMode !== 'manual'}
                  faviconVersion={faviconVersion}
                  isBroken={Boolean(brokenUrls?.has(ql.url))}
                  onEdit={onEditQuickLink}
                  onDelete={onDeleteQuickLink}
                />
              ))}
            </SortableContext>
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
      )}
    </header>
  );
}
