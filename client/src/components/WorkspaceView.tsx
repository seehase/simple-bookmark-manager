import {
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  type Board,
  type BookmarkItem,
  type BookmarkList,
  type IconConfig,
  isSafeHttpUrl,
  type QuickLink,
  type TrashEntry,
  type UserConfig,
  type UserPublic,
  type WorkspacePayload,
} from '@sbm/shared';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type LegalPageSummary, legalApi, toolsApi, trashApi, workspaceApi } from '../api/client';
import { useI18n } from '../i18n';
import {
  computeBoardReorder,
  computeItemMove,
  computeListMove,
  computeQuickLinkReorder,
  makeColDndId,
  makeListDndId,
  parseDndId,
  sbmCollisionDetection,
} from '../utils/dndHelpers';
import { AdminUsersModal } from './AdminUsersModal';
import { BookmarkListCard } from './BookmarkListCard';
import { ExportHtmlModal } from './ExportHtmlModal';
import { HelpDocsModal } from './HelpDocsModal';
import { InvitesPanel } from './InvitesPanel';
import { ItemIcon } from './ItemIcon';
import { LegalModal } from './LegalModal';
import {
  AboutModal,
  BoardModal,
  BookmarkModal,
  ConfirmDeleteModal,
  ListModal,
  SettingsModal,
  type SettingsTab,
  TransferListModal,
} from './Modals';
import { TopBar } from './TopBar';
import { TrashDrawer } from './TrashDrawer';
import { UndoToast } from './UndoToast';

function DroppableColumn({
  colIndex,
  listIds,
  isDraggingList,
  children,
}: {
  colIndex: number;
  listIds: string[];
  isDraggingList: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: makeColDndId(colIndex) });
  return (
    <SortableContext
      items={listIds.map((id) => makeListDndId(id))}
      strategy={verticalListSortingStrategy}
    >
      <div
        ref={setNodeRef}
        className={`flex flex-col gap-4 min-w-0 min-h-[60vh] h-full rounded-xl p-1 -m-1 transition-colors ${
          isOver && isDraggingList
            ? 'bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-dashed ring-blue-400'
            : isDraggingList && listIds.length === 0
              ? 'border-2 border-dashed border-slate-200 dark:border-slate-800'
              : ''
        }`}
      >
        {children}
        {isDraggingList && listIds.length === 0 && (
          <div className="flex-1 flex items-center justify-center p-6 text-xs font-medium text-slate-400 dark:text-slate-500">
            Drop list here
          </div>
        )}
      </div>
    </SortableContext>
  );
}

interface WorkspaceViewProps {
  user: UserPublic;
  features?: { allowIconUploads: boolean; allowIconUrlProxy: boolean };
  backendVersion: string;
  onThemeChange: (theme: UserConfig['theme']) => void;
  onShowStartPage?: () => void;
  onLogout: () => void;
}

type ModalState =
  | { kind: 'none' }
  | { kind: 'add-list'; columnIndex: number }
  | { kind: 'edit-list'; list: BookmarkList }
  | { kind: 'add-item'; listId: string; initialUrl?: string; initialTitle?: string }
  | { kind: 'edit-item'; listId: string; item: BookmarkItem }
  | { kind: 'add-quicklink' }
  | { kind: 'edit-quicklink'; quickLink: QuickLink }
  | { kind: 'add-board' }
  | { kind: 'edit-board'; board: Board }
  | { kind: 'confirm-delete-board'; board: Board }
  | { kind: 'confirm-delete-list'; list: BookmarkList }
  | { kind: 'transfer-list'; list: BookmarkList }
  | { kind: 'manage-users' }
  | { kind: 'help' }
  | { kind: 'export-html'; boardId: string }
  | { kind: 'settings'; initialTab: SettingsTab }
  | { kind: 'about' };

interface UndoAction {
  message: string;
  undo: () => Promise<void>;
}

const COLUMN_GRID_CLASS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-5',
  6: 'grid-cols-1 md:grid-cols-3 lg:grid-cols-6',
};

export function WorkspaceView({
  user,
  features,
  backendVersion,
  onThemeChange,
  onShowStartPage,
  onLogout,
}: WorkspaceViewProps) {
  const { locale, setLocale } = useI18n();
  const allowIconUploads = features?.allowIconUploads ?? user.role === 'admin';
  const allowIconUrlProxy = features?.allowIconUrlProxy ?? user.role === 'admin';
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSearchIdx, setSelectedSearchIdx] = useState(-1);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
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
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    if (workspace?.config.language) {
      setLocale(workspace.config.language);
    }
  }, [workspace?.config.language, setLocale]);
  const [overDragId, setOverDragId] = useState<string | null>(null);
  const [faviconVersion, setFaviconVersion] = useState(0);
  const [trashOpen, setTrashOpen] = useState(false);
  const [trashItems, setTrashItems] = useState<TrashEntry[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashBusyId, setTrashBusyId] = useState<string | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(() => new Set());
  const [brokenCheckStatus, setBrokenCheckStatus] = useState<string | null>(null);
  const [checkingBrokenLinks, setCheckingBrokenLinks] = useState(false);
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const initialBoardAppliedRef = useRef(false);

  const loadWorkspace = useCallback(
    async (currentEtag?: string | null) => {
      try {
        const res = await workspaceApi.getWorkspace(currentEtag);
        if (!res.notModified && res.workspace) {
          let nextWorkspace = res.workspace;
          if (
            !initialBoardAppliedRef.current &&
            nextWorkspace.config.defaultBoardMode === 'first' &&
            nextWorkspace.config.boards.length > 0
          ) {
            nextWorkspace = {
              ...nextWorkspace,
              config: {
                ...nextWorkspace.config,
                activeBoardId: nextWorkspace.config.boards[0].id,
              },
            };
          }
          initialBoardAppliedRef.current = true;
          setWorkspace(nextWorkspace);
          setEtag(res.etag);
          onThemeChange(nextWorkspace.config.theme);

          // One-click bookmarklet query param capture (?addUrl=...&addTitle=...)
          const params = new URLSearchParams(window.location.search);
          const addUrl = params.get('addUrl');
          if (addUrl && isSafeHttpUrl(addUrl)) {
            const addTitle = (params.get('addTitle') ?? '').slice(0, 120);
            const targetBoard =
              nextWorkspace.config.boards.find(
                (b) => b.id === nextWorkspace.config.activeBoardId,
              ) ?? nextWorkspace.config.boards[0];
            const firstListId = targetBoard?.columns
              .flat()
              .find((id) => Boolean(nextWorkspace.lists[id]));
            if (firstListId) {
              setModal({
                kind: 'add-item',
                listId: firstListId,
                initialUrl: addUrl,
                initialTitle: addTitle,
              });
            }
            window.history.replaceState({}, '', window.location.pathname);
          }
        }
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load workspace');
      } finally {
        setLoading(false);
      }
    },
    [onThemeChange],
  );

  const loadTrash = useCallback(async () => {
    setTrashLoading(true);
    try {
      const res = await trashApi.list();
      setTrashItems(res.items);
    } catch {
      // Non-fatal
    } finally {
      setTrashLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      void loadWorkspace();
      void loadTrash();
    });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace, loadTrash]);

  // Cross-device sync on tab focus via ETag/304
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        void loadWorkspace(etag);
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [etag, loadWorkspace]);

  const showUndo = useCallback((action: UndoAction) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoAction(action);
    undoTimerRef.current = setTimeout(() => {
      setUndoAction(null);
    }, 5000);
  }, []);

  const activeBoard = useMemo<Board | null>(() => {
    if (!workspace) return null;
    return (
      workspace.config.boards.find((b) => b.id === workspace.config.activeBoardId) ??
      workspace.config.boards[0] ??
      null
    );
  }, [workspace]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Flatten visible filtered bookmarks for keyboard ↑/↓ navigation
  const visibleFilteredItems = useMemo<BookmarkItem[]>(() => {
    if (!workspace || !activeBoard || !normalizedQuery) return [];
    const results: BookmarkItem[] = [];
    for (const col of activeBoard.columns) {
      for (const listId of col) {
        const list = workspace.lists[listId];
        if (!list) continue;
        for (const item of list.items) {
          if (
            item.title.toLowerCase().includes(normalizedQuery) ||
            item.url.toLowerCase().includes(normalizedQuery) ||
            (item.notes?.toLowerCase().includes(normalizedQuery) ?? false) ||
            (item.tags?.some((t) => t.toLowerCase().includes(normalizedQuery)) ?? false) ||
            list.title.toLowerCase().includes(normalizedQuery)
          ) {
            results.push(item);
          }
        }
      }
    }
    return results;
  }, [workspace, activeBoard, normalizedQuery]);

  // Cross-board search matches on OTHER boards
  const otherBoardMatches = useMemo(() => {
    if (!workspace || !activeBoard || !normalizedQuery) return [];
    const matches: { board: Board; listTitle: string; item: BookmarkItem }[] = [];
    for (const board of workspace.config.boards) {
      if (board.id === activeBoard.id) continue;
      for (const col of board.columns) {
        for (const listId of col) {
          const list = workspace.lists[listId];
          if (!list) continue;
          for (const item of list.items) {
            if (
              item.title.toLowerCase().includes(normalizedQuery) ||
              item.url.toLowerCase().includes(normalizedQuery) ||
              (item.notes?.toLowerCase().includes(normalizedQuery) ?? false) ||
              (item.tags?.some((t) => t.toLowerCase().includes(normalizedQuery)) ?? false) ||
              list.title.toLowerCase().includes(normalizedQuery)
            ) {
              matches.push({ board, listTitle: list.title, item });
            }
          }
        }
      }
    }
    return matches.slice(0, 24);
  }, [workspace, activeBoard, normalizedQuery]);

  const highlightedItem =
    selectedSearchIdx >= 0 && selectedSearchIdx < visibleFilteredItems.length
      ? visibleFilteredItems[selectedSearchIdx]
      : null;

  // Keyboard-first navigation: /, ↑, ↓, Esc
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (modal.kind !== 'none') {
          setModal({ kind: 'none' });
        } else if (searchQuery) {
          setSearchQuery('');
          setSelectedSearchIdx(-1);
        }
        return;
      }

      if (e.key === '/' && !inEditable && modal.kind === 'none') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (visibleFilteredItems.length > 0 && modal.kind === 'none') {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedSearchIdx((prev) => (prev + 1) % visibleFilteredItems.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedSearchIdx((prev) => (prev <= 0 ? visibleFilteredItems.length - 1 : prev - 1));
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modal.kind, searchQuery, visibleFilteredItems.length]);

  async function handleUpdateConfig(patch: Partial<UserConfig>) {
    if (!workspace) return;
    const { config } = await workspaceApi.updateConfig(patch);
    setWorkspace((prev) => (prev ? { ...prev, config } : prev));
    onThemeChange(config.theme);
  }

  async function handleRefreshIconCache() {
    try {
      const res = await toolsApi.refreshFaviconCache();
      setFaviconVersion(res.cacheVersion);
    } catch {
      setFaviconVersion(Date.now());
    }
  }

  async function handleFindBrokenLinks() {
    if (!workspace || !activeBoard || checkingBrokenLinks) return;
    const urls = new Set<string>();
    for (const ql of workspace.config.quickLinks) urls.add(ql.url);
    for (const listId of activeBoard.columns.flat()) {
      const list = workspace.lists[listId];
      if (!list) continue;
      for (const item of list.items) urls.add(item.url);
    }
    const urlList = Array.from(urls).slice(0, 150);
    if (urlList.length === 0) {
      setBrokenCheckStatus('No links on this board to check.');
      return;
    }

    setCheckingBrokenLinks(true);
    setBrokenCheckStatus('Checking links on current board...');
    try {
      const res = await toolsApi.checkBrokenLinks(urlList);
      setBrokenUrls(new Set(res.brokenUrls));
      setBrokenCheckStatus(
        res.brokenUrls.length === 0
          ? `Checked ${res.checkedCount} links — no broken links found${res.skippedCount > 0 ? ` (${res.skippedCount} local/private skipped)` : ''}.`
          : `Found ${res.brokenUrls.length} broken link${res.brokenUrls.length === 1 ? '' : 's'} (marked with strikethrough) out of ${res.checkedCount} checked.`,
      );
    } catch {
      setBrokenCheckStatus('Failed to check broken links.');
    } finally {
      setCheckingBrokenLinks(false);
    }
  }

  async function handleToggleTheme() {
    if (!workspace) return;
    const nextTheme = workspace.config.theme === 'dark' ? 'light' : 'dark';
    await handleUpdateConfig({ theme: nextTheme });
  }

  function handleSearchSubmit() {
    if (!workspace || !searchQuery.trim()) return;
    if (highlightedItem) {
      window.open(
        highlightedItem.url,
        workspace.config.openLinksInNewTab ? '_blank' : '_self',
        'noopener,noreferrer',
      );
      return;
    }
    const url = workspace.config.searchEngine.urlTemplate.replace(
      '%s',
      encodeURIComponent(searchQuery.trim()),
    );
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleImportFile(file: File) {
    setImportStatus(null);
    const content = await file.text();
    const format = file.name.toLowerCase().endsWith('.html') ? 'html' : 'json';
    try {
      const res = await toolsApi.importBookmarks(format, content);
      const boardSummary = res.importedBoards > 0 ? `${res.importedBoards} board(s), ` : '';
      setImportStatus(
        `Imported ${res.importedBookmarks} bookmarks across ${boardSummary}${res.importedLists} list(s).`,
      );
      await loadWorkspace();
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Import failed');
    }
  }

  async function handleSaveList(data: { title: string; color: string; icon: IconConfig }) {
    if (!workspace || !activeBoard) return;
    if (modal.kind === 'add-list') {
      const res = await workspaceApi.createList({
        boardId: activeBoard.id,
        columnIndex: modal.columnIndex,
        ...data,
      });
      setWorkspace((prev) =>
        prev
          ? {
              config: res.config,
              lists: { ...prev.lists, [res.list.id]: res.list },
            }
          : prev,
      );
    } else if (modal.kind === 'edit-list') {
      const { list } = await workspaceApi.updateList(modal.list.id, data);
      setWorkspace((prev) =>
        prev ? { ...prev, lists: { ...prev.lists, [list.id]: list } } : prev,
      );
    }
    setModal({ kind: 'none' });
  }

  async function handleDeleteList(list: BookmarkList) {
    if (!workspace || !activeBoard) return;
    const colIdx = activeBoard.columns.findIndex((col) => col.includes(list.id));
    const { config } = await workspaceApi.deleteList(list.id);
    setWorkspace((prev) => {
      if (!prev) return prev;
      const nextLists = { ...prev.lists };
      delete nextLists[list.id];
      return { config, lists: nextLists };
    });
    showUndo({
      message: `Deleted list "${list.title}"`,
      undo: async () => {
        const res = await workspaceApi.createList({
          boardId: activeBoard.id,
          columnIndex: Math.max(0, colIdx),
          title: list.title,
          color: list.color,
          icon: list.icon,
          items: list.items,
        });
        setWorkspace((prev) =>
          prev ? { config: res.config, lists: { ...prev.lists, [res.list.id]: res.list } } : prev,
        );
      },
    });
  }

  async function handleSaveItem(data: {
    title: string;
    url: string;
    icon: IconConfig;
    notes?: string;
    tags?: string[];
  }) {
    if (!workspace) return;
    if (modal.kind === 'add-item') {
      const target = workspace.lists[modal.listId];
      if (!target) return;
      const newItem: BookmarkItem = {
        id: crypto.randomUUID(),
        ...data,
      };
      const insertAtTop = (workspace.config.newBookmarkPosition ?? 'top') === 'top';
      const nextItems = insertAtTop ? [newItem, ...target.items] : [...target.items, newItem];
      const { list } = await workspaceApi.updateList(target.id, {
        items: nextItems,
      });
      setWorkspace((prev) =>
        prev ? { ...prev, lists: { ...prev.lists, [list.id]: list } } : prev,
      );
    } else if (modal.kind === 'edit-item') {
      const target = workspace.lists[modal.listId];
      if (!target) return;
      const nextItems = target.items.map((it) =>
        it.id === modal.item.id ? { ...it, ...data } : it,
      );
      const { list } = await workspaceApi.updateList(target.id, { items: nextItems });
      setWorkspace((prev) =>
        prev ? { ...prev, lists: { ...prev.lists, [list.id]: list } } : prev,
      );
    }
    setModal({ kind: 'none' });
  }

  async function handleDeleteItem(listId: string, item: BookmarkItem) {
    if (!workspace) return;
    const target = workspace.lists[listId];
    if (!target) return;
    const prevItems = [...target.items];
    const { list } = await workspaceApi.deleteBookmark(listId, item.id);
    setWorkspace((prev) => (prev ? { ...prev, lists: { ...prev.lists, [list.id]: list } } : prev));
    void loadTrash();
    showUndo({
      message: `Deleted "${item.title}"`,
      undo: async () => {
        const restored = await workspaceApi.updateList(listId, { items: prevItems });
        setWorkspace((prev) =>
          prev ? { ...prev, lists: { ...prev.lists, [restored.list.id]: restored.list } } : prev,
        );
      },
    });
  }

  async function handleSaveQuickLink(data: { title: string; url: string; icon: IconConfig }) {
    if (!workspace) return;
    let nextQuickLinks: QuickLink[];
    if (modal.kind === 'add-quicklink') {
      nextQuickLinks = [...workspace.config.quickLinks, { id: crypto.randomUUID(), ...data }];
    } else if (modal.kind === 'edit-quicklink') {
      nextQuickLinks = workspace.config.quickLinks.map((ql) =>
        ql.id === modal.quickLink.id ? { ...ql, ...data } : ql,
      );
    } else {
      return;
    }
    await handleUpdateConfig({ quickLinks: nextQuickLinks });
    setModal({ kind: 'none' });
  }

  async function handleDeleteQuickLink(ql: QuickLink) {
    if (!workspace) return;
    const prevQuickLinks = [...workspace.config.quickLinks];
    await handleUpdateConfig({
      quickLinks: prevQuickLinks.filter((q) => q.id !== ql.id),
    });
    showUndo({
      message: `Deleted quick link "${ql.title}"`,
      undo: async () => {
        await handleUpdateConfig({ quickLinks: prevQuickLinks });
      },
    });
  }

  async function handleSaveBoard(title: string) {
    if (modal.kind === 'add-board') {
      const { config } = await workspaceApi.createBoard(title);
      setWorkspace((prev) => (prev ? { ...prev, config } : prev));
    } else if (modal.kind === 'edit-board') {
      const { config } = await workspaceApi.updateBoard(modal.board.id, { title });
      setWorkspace((prev) => (prev ? { ...prev, config } : prev));
    }
    setModal({ kind: 'none' });
  }

  async function handleDeleteBoard(board: Board) {
    const { config } = await workspaceApi.deleteBoard(board.id);
    setWorkspace((prev) => (prev ? { ...prev, config } : prev));
    void loadTrash();
  }

  async function handleRestoreTrash(
    entry: TrashEntry,
    target?: {
      targetBoardId?: string;
      targetColumnIndex?: number;
      targetListId?: string;
      targetIndex?: number;
    },
  ) {
    setTrashBusyId(entry.id);
    try {
      const { workspace: nextWs } = await trashApi.restore(entry.id, target);
      setWorkspace(nextWs);
      onThemeChange(nextWs.config.theme);
      setTrashItems((prev) => prev.filter((e) => e.id !== entry.id));
    } finally {
      setTrashBusyId(null);
    }
  }

  async function handleDeleteTrashPermanent(entryId: string) {
    setTrashBusyId(entryId);
    try {
      await trashApi.remove(entryId);
      setTrashItems((prev) => prev.filter((e) => e.id !== entryId));
    } finally {
      setTrashBusyId(null);
    }
  }

  async function handleEmptyTrash() {
    setTrashBusyId('empty');
    try {
      await trashApi.empty();
      setTrashItems([]);
    } finally {
      setTrashBusyId(null);
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(String(event.active.id));
    setOverDragId(null);
  }

  function handleDragOver(event: DragOverEvent) {
    setOverDragId(event.over ? String(event.over.id) : null);
  }

  function handleDragCancel() {
    setActiveDragId(null);
    setOverDragId(null);
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    setOverDragId(null);
    if (!workspace || !activeBoard || !event.over) return;
    const activeRaw = String(event.active.id);
    const overRaw = String(event.over.id);
    if (activeRaw === overRaw) return;

    const parsedActive = parseDndId(activeRaw);
    const parsedOver = parseDndId(overRaw);

    if (parsedActive.kind === 'board') {
      const reordered = computeBoardReorder(workspace.config.boards, activeRaw, overRaw);
      if (reordered) {
        setWorkspace((prev) =>
          prev ? { ...prev, config: { ...prev.config, boards: reordered } } : prev,
        );
        void handleUpdateConfig({ boards: reordered });
      }
      return;
    }

    if (parsedActive.kind === 'ql') {
      if (workspace.config.sortMode !== 'manual') return;
      const reordered = computeQuickLinkReorder(workspace.config.quickLinks, activeRaw, overRaw);
      if (reordered) {
        setWorkspace((prev) =>
          prev ? { ...prev, config: { ...prev.config, quickLinks: reordered } } : prev,
        );
        void handleUpdateConfig({ quickLinks: reordered });
      }
      return;
    }

    if (parsedActive.kind === 'list') {
      // Drop list onto another board tab -> move list directly to that board
      if (parsedOver.kind === 'board' && parsedOver.boardId !== activeBoard.id) {
        const list = workspace.lists[parsedActive.listId];
        const targetBoard = workspace.config.boards.find((b) => b.id === parsedOver.boardId);
        if (!list || !targetBoard) return;
        const prevBoardId = activeBoard.id;
        const res = await workspaceApi.transferList(list.id, {
          targetBoardId: targetBoard.id,
          mode: 'move',
          targetColumnIndex: 0,
        });
        setWorkspace((prev) => (prev ? { ...prev, config: res.config } : prev));
        showUndo({
          message: `Moved "${list.title}" to "${targetBoard.title}"`,
          undo: async () => {
            const reverted = await workspaceApi.transferList(list.id, {
              targetBoardId: prevBoardId,
              mode: 'move',
              targetColumnIndex: 0,
            });
            setWorkspace((prev) => (prev ? { ...prev, config: reverted.config } : prev));
          },
        });
        return;
      }

      const nextColumns = computeListMove(activeBoard.columns, parsedActive.listId, overRaw);
      if (!nextColumns) return;

      const prevWorkspace = workspace;
      const nextBoards = workspace.config.boards.map((b) =>
        b.id === activeBoard.id ? { ...b, columns: nextColumns } : b,
      );
      setWorkspace({
        ...workspace,
        config: { ...workspace.config, boards: nextBoards },
      });

      try {
        const { config } = await workspaceApi.updateBoard(activeBoard.id, {
          columns: nextColumns,
        });
        setWorkspace((prev) => (prev ? { ...prev, config } : prev));
      } catch {
        setWorkspace(prevWorkspace);
      }
      return;
    }

    if (parsedActive.kind === 'item') {
      // Drop bookmark onto Quick Links bar -> pin it as a Quick Link
      if (parsedOver.kind === 'ql-dropzone' || parsedOver.kind === 'ql') {
        const sourceItem = workspace.lists[parsedActive.listId]?.items.find(
          (it) => it.id === parsedActive.itemId,
        );
        if (!sourceItem || workspace.config.quickLinks.length >= 24) return;
        const prevQuickLinks = [...workspace.config.quickLinks];
        const newQl: QuickLink = {
          id: crypto.randomUUID(),
          title: sourceItem.title.slice(0, 60),
          url: sourceItem.url,
          icon: { ...sourceItem.icon },
        };
        await handleUpdateConfig({ quickLinks: [...prevQuickLinks, newQl] });
        showUndo({
          message: `Pinned "${sourceItem.title}" to Quick Links`,
          undo: async () => {
            await handleUpdateConfig({ quickLinks: prevQuickLinks });
          },
        });
        return;
      }

      const plan = computeItemMove(
        workspace.lists,
        parsedActive.listId,
        parsedActive.itemId,
        overRaw,
      );
      if (!plan) return;

      const prevWorkspace = workspace;
      setWorkspace({ ...workspace, lists: plan.nextLists });

      try {
        const { sourceList, targetList } = await workspaceApi.moveItem({
          sourceListId: plan.sourceListId,
          targetListId: plan.targetListId,
          itemId: plan.itemId,
          targetIndex: plan.targetIndex,
        });
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                lists: {
                  ...prev.lists,
                  [sourceList.id]: sourceList,
                  [targetList.id]: targetList,
                },
              }
            : prev,
        );
      } catch {
        setWorkspace(prevWorkspace);
      }
      return;
    }

    if (parsedActive.kind === 'trash') {
      const entry = trashItems.find((e) => e.id === parsedActive.entryId);
      if (!entry) return;
      const parsedOver = parseDndId(overRaw);

      if (entry.type === 'bookmark') {
        if (parsedOver.kind === 'list') {
          await handleRestoreTrash(entry, { targetListId: parsedOver.listId });
        } else if (parsedOver.kind === 'item') {
          const destList = workspace.lists[parsedOver.listId];
          const idx = destList?.items.findIndex((it) => it.id === parsedOver.itemId) ?? 0;
          await handleRestoreTrash(entry, {
            targetListId: parsedOver.listId,
            targetIndex: Math.max(0, idx),
          });
        }
      } else if (entry.type === 'list') {
        if (parsedOver.kind === 'col') {
          await handleRestoreTrash(entry, {
            targetBoardId: activeBoard.id,
            targetColumnIndex: parsedOver.colIndex,
          });
        } else if (parsedOver.kind === 'list') {
          const colIdx = activeBoard.columns.findIndex((c) => c.includes(parsedOver.listId));
          await handleRestoreTrash(entry, {
            targetBoardId: activeBoard.id,
            targetColumnIndex: colIdx >= 0 ? colIdx : 0,
          });
        }
      }
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">Loading your bookmarks...</p>
      </main>
    );
  }

  if (error || !workspace || !activeBoard) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 gap-3">
        <p role="alert" className="text-sm text-red-600">
          {error ?? 'Failed to load workspace'}
        </p>
        <button
          type="button"
          onClick={() => void loadWorkspace()}
          className="rounded-lg bg-blue-600 text-white px-4 py-1.5 text-sm cursor-pointer"
        >
          Retry
        </button>
      </main>
    );
  }

  const gridClass = COLUMN_GRID_CLASS[workspace.config.columnCount] ?? COLUMN_GRID_CLASS[4];
  const activeDragParsed = activeDragId ? parseDndId(activeDragId) : null;
  const isDraggingList =
    activeDragParsed?.kind === 'list' ||
    (activeDragParsed?.kind === 'trash' && activeDragParsed.entryType === 'list');
  const draggedTrashEntry =
    activeDragParsed?.kind === 'trash'
      ? (trashItems.find((e) => e.id === activeDragParsed.entryId) ?? null)
      : null;
  const draggedList =
    activeDragParsed?.kind === 'list'
      ? workspace.lists[activeDragParsed.listId]
      : draggedTrashEntry?.type === 'list'
        ? draggedTrashEntry.list
        : null;
  const draggedItem =
    activeDragParsed?.kind === 'item'
      ? (workspace.lists[activeDragParsed.listId]?.items.find(
          (it) => it.id === activeDragParsed.itemId,
        ) ?? null)
      : draggedTrashEntry?.type === 'bookmark'
        ? draggedTrashEntry.item
        : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <DndContext
        sensors={sensors}
        collisionDetection={sbmCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragCancel={handleDragCancel}
        onDragEnd={(event) => void handleDragEnd(event)}
      >
        <TopBar
          username={user.username}
          config={workspace.config}
          activeBoard={activeBoard}
          searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          onSearchChange={(q) => {
            setSearchQuery(q);
            setSelectedSearchIdx(-1);
          }}
          onSearchSubmit={handleSearchSubmit}
          onSelectBoard={(boardId) => void handleUpdateConfig({ activeBoardId: boardId })}
          onAddBoard={() => setModal({ kind: 'add-board' })}
          onRenameBoard={(board) => setModal({ kind: 'edit-board', board })}
          onExportBoardHtml={(board) => setModal({ kind: 'export-html', boardId: board.id })}
          onDeleteBoard={(board) => setModal({ kind: 'confirm-delete-board', board })}
          onAddQuickLink={() => setModal({ kind: 'add-quicklink' })}
          onEditQuickLink={(quickLink) => setModal({ kind: 'edit-quicklink', quickLink })}
          onDeleteQuickLink={(ql) => void handleDeleteQuickLink(ql)}
          onAddList={() => setModal({ kind: 'add-list', columnIndex: 0 })}
          onToggleTheme={() => void handleToggleTheme()}
          onOpenSettings={(tab = 'appearance') => setModal({ kind: 'settings', initialTab: tab })}
          onOpenTrash={() => {
            setTrashOpen((prev) => {
              const next = !prev;
              if (next) void loadTrash();
              return next;
            });
          }}
          trashCount={trashItems.length}
          trashOpen={trashOpen}
          onFindBrokenLinks={() => void handleFindBrokenLinks()}
          checkingBrokenLinks={checkingBrokenLinks}
          onManageUsers={() => setModal({ kind: 'manage-users' })}
          onRefreshIconCache={() => void handleRefreshIconCache()}
          onOpenHelp={() => setModal({ kind: 'help' })}
          onShowStartPage={onShowStartPage}
          onOpenAbout={() => setModal({ kind: 'about' })}
          onLogout={onLogout}
          isAdmin={user.role === 'admin'}
          faviconVersion={faviconVersion}
          isDraggingBookmark={activeDragParsed?.kind === 'item'}
          brokenUrls={brokenUrls}
        />

        <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 py-5">
          {brokenCheckStatus && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200">
              <span>{brokenCheckStatus}</span>
              <button
                type="button"
                onClick={() => {
                  setBrokenUrls(new Set());
                  setBrokenCheckStatus(null);
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
              >
                Clear
              </button>
            </div>
          )}

          {otherBoardMatches.length > 0 && (
            <section
              aria-label="Matches on other boards"
              className="mb-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 px-3.5 py-2.5"
            >
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-300 mb-2">
                Matches on other boards ({otherBoardMatches.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {otherBoardMatches.map(({ board, listTitle, item }) => (
                  <button
                    key={`${board.id}:${item.id}`}
                    type="button"
                    onClick={() => void handleUpdateConfig({ activeBoardId: board.id })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs hover:border-blue-400 cursor-pointer"
                  >
                    <ItemIcon
                      icon={item.icon}
                      title={item.title}
                      url={item.url}
                      size={14}
                      cacheVersion={faviconVersion}
                    />
                    <span className="font-medium text-slate-800 dark:text-slate-100">
                      {item.title}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {board.title} / {listTitle}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className={`grid ${gridClass} gap-4 items-stretch`}>
            {activeBoard.columns.map((columnListIds, colIndex) => (
              <DroppableColumn
                key={colIndex}
                colIndex={colIndex}
                listIds={columnListIds}
                isDraggingList={isDraggingList}
              >
                {columnListIds.map((listId) => {
                  const list = workspace.lists[listId];
                  if (!list) return null;

                  const baseItems = normalizedQuery
                    ? list.items.filter(
                        (item) =>
                          item.title.toLowerCase().includes(normalizedQuery) ||
                          item.url.toLowerCase().includes(normalizedQuery) ||
                          (item.notes?.toLowerCase().includes(normalizedQuery) ?? false) ||
                          (item.tags?.some((t) => t.toLowerCase().includes(normalizedQuery)) ??
                            false) ||
                          list.title.toLowerCase().includes(normalizedQuery),
                      )
                    : list.items;

                  const filteredItems =
                    workspace.config.sortMode === 'alpha-asc'
                      ? [...baseItems].sort((a, b) => a.title.localeCompare(b.title))
                      : workspace.config.sortMode === 'alpha-desc'
                        ? [...baseItems].sort((a, b) => b.title.localeCompare(a.title))
                        : baseItems;

                  if (
                    normalizedQuery &&
                    filteredItems.length === 0 &&
                    !list.title.toLowerCase().includes(normalizedQuery)
                  ) {
                    return null;
                  }

                  const isListDropTarget =
                    overDragId === makeListDndId(list.id) &&
                    activeDragId !== makeListDndId(list.id);

                  return (
                    <BookmarkListCard
                      key={list.id}
                      list={list}
                      items={filteredItems}
                      openInNewTab={workspace.config.openLinksInNewTab}
                      showBorders={workspace.config.showListBorders}
                      listTitleSize={workspace.config.listTitleSize}
                      bookmarkTitleSize={workspace.config.bookmarkTitleSize}
                      highlightedItemId={highlightedItem?.id ?? null}
                      isDropTarget={isListDropTarget}
                      dndDisabled={Boolean(normalizedQuery)}
                      itemDndDisabled={workspace.config.sortMode !== 'manual'}
                      faviconVersion={faviconVersion}
                      brokenUrls={brokenUrls}
                      onToggleCollapse={() => {
                        void workspaceApi
                          .updateList(list.id, { collapsed: !list.collapsed })
                          .then(({ list: updated }) =>
                            setWorkspace((prev) =>
                              prev
                                ? { ...prev, lists: { ...prev.lists, [updated.id]: updated } }
                                : prev,
                            ),
                          );
                      }}
                      onTransferList={() => setModal({ kind: 'transfer-list', list })}
                      onEditList={() => setModal({ kind: 'edit-list', list })}
                      onDeleteList={() => setModal({ kind: 'confirm-delete-list', list })}
                      onAddItem={() => setModal({ kind: 'add-item', listId: list.id })}
                      onEditItem={(item) => setModal({ kind: 'edit-item', listId: list.id, item })}
                      onDeleteItem={(item) => void handleDeleteItem(list.id, item)}
                    />
                  );
                })}
              </DroppableColumn>
            ))}
          </div>

          <DragOverlay dropAnimation={null}>
            {draggedList && (
              <div className="rounded-xl border-2 border-blue-500 bg-white dark:bg-slate-900 shadow-xl px-3.5 py-2.5 flex items-center justify-between gap-3 w-64 opacity-95">
                <div className="flex items-center gap-2 min-w-0">
                  {draggedList.icon?.type !== 'auto' && (
                    <ItemIcon
                      icon={draggedList.icon}
                      title={draggedList.title}
                      size={16}
                      color={draggedList.color}
                    />
                  )}
                  <span
                    className="font-semibold text-sm truncate"
                    style={{ color: draggedList.color }}
                  >
                    {draggedList.title}
                  </span>
                </div>
                <span className="text-xs text-slate-400 shrink-0">
                  {draggedList.items.length} links
                </span>
              </div>
            )}
            {draggedItem && (
              <div className="rounded-lg border-2 border-blue-500 bg-white dark:bg-slate-900 shadow-lg px-3 py-1.5 flex items-center gap-2 max-w-xs text-sm opacity-95">
                <ItemIcon
                  icon={draggedItem.icon}
                  title={draggedItem.title}
                  url={draggedItem.url}
                  size={16}
                />
                <span className="truncate font-medium">{draggedItem.title}</span>
              </div>
            )}
          </DragOverlay>
          {trashOpen && (
            <TrashDrawer
              items={trashItems}
              loading={trashLoading}
              busyId={trashBusyId}
              onRestore={(entry) => void handleRestoreTrash(entry)}
              onDeletePermanent={(entryId) => void handleDeleteTrashPermanent(entryId)}
              onEmpty={() => void handleEmptyTrash()}
              onClose={() => setTrashOpen(false)}
            />
          )}
        </main>
      </DndContext>

      {(modal.kind === 'add-list' || modal.kind === 'edit-list') && (
        <ListModal
          mode={modal.kind === 'add-list' ? 'add' : 'edit'}
          initialTitle={modal.kind === 'edit-list' ? modal.list.title : ''}
          initialColor={modal.kind === 'edit-list' ? modal.list.color : '#3b82f6'}
          initialIcon={modal.kind === 'edit-list' ? modal.list.icon : { type: 'auto', value: '' }}
          allowUpload={allowIconUploads}
          allowIconUrl={allowIconUrlProxy}
          onSave={(data) => void handleSaveList(data)}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {(modal.kind === 'add-item' || modal.kind === 'edit-item') && (
        <BookmarkModal
          mode={modal.kind === 'add-item' ? 'add' : 'edit'}
          initialTitle={modal.kind === 'edit-item' ? modal.item.title : (modal.initialTitle ?? '')}
          initialUrl={modal.kind === 'edit-item' ? modal.item.url : (modal.initialUrl ?? '')}
          initialIcon={modal.kind === 'edit-item' ? modal.item.icon : { type: 'auto', value: '' }}
          initialNotes={modal.kind === 'edit-item' ? (modal.item.notes ?? '') : ''}
          initialTags={modal.kind === 'edit-item' ? (modal.item.tags ?? []) : []}
          allowUpload={allowIconUploads}
          allowIconUrl={allowIconUrlProxy}
          onFetchTitle={(url) => toolsApi.fetchTitle(url).catch(() => null)}
          onSave={(data) => void handleSaveItem(data)}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {(modal.kind === 'add-quicklink' || modal.kind === 'edit-quicklink') && (
        <BookmarkModal
          mode={modal.kind === 'add-quicklink' ? 'add' : 'edit'}
          initialTitle={modal.kind === 'edit-quicklink' ? modal.quickLink.title : ''}
          initialUrl={modal.kind === 'edit-quicklink' ? modal.quickLink.url : ''}
          initialIcon={
            modal.kind === 'edit-quicklink' ? modal.quickLink.icon : { type: 'auto', value: '' }
          }
          allowUpload={allowIconUploads}
          allowIconUrl={allowIconUrlProxy}
          onSave={(data) => void handleSaveQuickLink(data)}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {modal.kind === 'confirm-delete-board' && (
        <ConfirmDeleteModal
          title={`Delete board "${modal.board.title}"?`}
          description={(() => {
            const listIds = modal.board.columns.flat();
            const bookmarkCount = listIds.reduce(
              (sum, id) => sum + (workspace.lists[id]?.items.length ?? 0),
              0,
            );
            return `Board "${modal.board.title}" contains ${listIds.length} list${listIds.length === 1 ? '' : 's'} and ${bookmarkCount} bookmark${bookmarkCount === 1 ? '' : 's'}.`;
          })()}
          onConfirm={() => {
            const board = modal.board;
            setModal({ kind: 'none' });
            void handleDeleteBoard(board);
          }}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {modal.kind === 'confirm-delete-list' && (
        <ConfirmDeleteModal
          title={`Delete list "${modal.list.title}"?`}
          description={`List "${modal.list.title}" contains ${modal.list.items.length} bookmark${modal.list.items.length === 1 ? '' : 's'}.`}
          onConfirm={() => {
            const list = modal.list;
            setModal({ kind: 'none' });
            void handleDeleteList(list).then(() => void loadTrash());
          }}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {modal.kind === 'transfer-list' && (
        <TransferListModal
          listTitle={modal.list.title}
          boards={workspace.config.boards}
          currentBoardId={activeBoard.id}
          onTransfer={(data) => {
            const sourceList = modal.list;
            const prevBoardId = activeBoard.id;
            const targetBoardTitle =
              workspace.config.boards.find((b) => b.id === data.targetBoardId)?.title ?? 'board';
            setModal({ kind: 'none' });
            void workspaceApi
              .transferList(sourceList.id, data)
              .then(({ list: transferred, config }) => {
                setWorkspace((prev) =>
                  prev
                    ? {
                        config,
                        lists: { ...prev.lists, [transferred.id]: transferred },
                      }
                    : prev,
                );
                showUndo({
                  message:
                    data.mode === 'move'
                      ? `Moved "${sourceList.title}" to "${targetBoardTitle}"`
                      : `Copied "${sourceList.title}" to "${targetBoardTitle}"`,
                  undo: async () => {
                    if (data.mode === 'move') {
                      const reverted = await workspaceApi.transferList(sourceList.id, {
                        targetBoardId: prevBoardId,
                        mode: 'move',
                        targetColumnIndex: 0,
                      });
                      setWorkspace((prev) => (prev ? { ...prev, config: reverted.config } : prev));
                    } else {
                      const removed = await workspaceApi.deleteList(transferred.id);
                      setWorkspace((prev) => {
                        if (!prev) return prev;
                        const nextLists = { ...prev.lists };
                        delete nextLists[transferred.id];
                        return { config: removed.config, lists: nextLists };
                      });
                    }
                  },
                });
              });
          }}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {(modal.kind === 'add-board' || modal.kind === 'edit-board') && (
        <BoardModal
          mode={modal.kind === 'add-board' ? 'add' : 'edit'}
          initialTitle={modal.kind === 'edit-board' ? modal.board.title : ''}
          onSave={(title) => void handleSaveBoard(title)}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {modal.kind === 'settings' && (
        <SettingsModal
          config={workspace.config}
          backendVersion={backendVersion}
          initialTab={modal.initialTab}
          onSave={(patch) => void handleUpdateConfig(patch)}
          onClose={() => {
            setImportStatus(null);
            setModal({ kind: 'none' });
          }}
          invitesSection={<InvitesPanel />}
          importExportSection={
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Import Bookmarks (Chrome, Firefox, Safari, Multi-Board HTML, or SBM JSON)
                </p>
                <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer">
                  Choose HTML or JSON File
                  <input
                    type="file"
                    accept=".json,.html,.htm,text/html,application/json"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportFile(file);
                    }}
                  />
                </label>
                {importStatus && (
                  <p role="status" className="mt-2 text-xs text-blue-600 dark:text-blue-400">
                    {importStatus}
                  </p>
                )}
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Export Bookmarks
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="/api/export?format=html"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Export as HTML File
                  </a>
                  <a
                    href="/api/export?format=json"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Export JSON Backup
                  </a>
                  <button
                    type="button"
                    onClick={() => setModal({ kind: 'export-html', boardId: activeBoard.id })}
                    className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 px-3 py-1.5 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                  >
                    Export Offline Start Page
                  </button>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  One-Click Bookmarklet (copy as browser bookmark URL)
                </p>
                <input
                  type="text"
                  readOnly
                  aria-label="Bookmarklet URL"
                  value={`javascript:void(window.open('${window.location.origin}/?addUrl='+encodeURIComponent(location.href)+'&addTitle='+encodeURIComponent(document.title),'_blank'))`}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300"
                />
              </div>
            </div>
          }
        />
      )}

      <footer className="max-w-[1600px] w-full mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500 border-t border-slate-200/60 dark:border-slate-800/60">
        <span>simple-bookmark-manager (SBM) v{__APP_VERSION__}</span>
        <div className="flex items-center gap-3">
          <a
            href="https://github.com/seehase/simple-bookmark-manager"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-slate-700 dark:hover:text-slate-300 hover:underline"
          >
            GitHub
          </a>
          <button
            type="button"
            onClick={() => setModal({ kind: 'about' })}
            className="hover:text-slate-700 dark:hover:text-slate-300 hover:underline cursor-pointer"
          >
            Disclaimer
          </button>
          {legalPages.map((p) => (
            <button
              key={p.slug}
              type="button"
              onClick={() => setActiveLegalSlug(p.slug)}
              className="hover:text-slate-700 dark:hover:text-slate-300 hover:underline cursor-pointer"
            >
              {p.title}
            </button>
          ))}
        </div>
      </footer>

      {modal.kind === 'about' && (
        <AboutModal
          backendVersion={backendVersion}
          onShowStartPage={
            onShowStartPage
              ? () => {
                  setModal({ kind: 'none' });
                  onShowStartPage();
                }
              : undefined
          }
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {activeLegalSlug && (
        <LegalModal
          slug={activeLegalSlug}
          onSelectSlug={setActiveLegalSlug}
          onClose={() => setActiveLegalSlug(null)}
        />
      )}

      {modal.kind === 'manage-users' && (
        <AdminUsersModal currentUserId={user.id} onClose={() => setModal({ kind: 'none' })} />
      )}

      {modal.kind === 'help' && <HelpDocsModal onClose={() => setModal({ kind: 'none' })} />}

      {modal.kind === 'export-html' && (
        <ExportHtmlModal
          boards={workspace.config.boards}
          initialBoardId={modal.boardId}
          config={workspace.config}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {undoAction && (
        <UndoToast
          message={undoAction.message}
          onUndo={() => {
            const action = undoAction;
            setUndoAction(null);
            void action.undo();
          }}
          onDismiss={() => setUndoAction(null)}
        />
      )}
    </div>
  );
}
