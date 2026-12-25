import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type {
  Board,
  BookmarkItem,
  BookmarkList,
  IconConfig,
  QuickLink,
  UserConfig,
  UserPublic,
  WorkspacePayload,
} from '@sbm/shared';
import { workspaceApi } from '../api/client';
import {
  computeItemMove,
  computeListMove,
  makeColDndId,
  makeListDndId,
  parseDndId,
} from '../utils/dndHelpers';
import { TopBar } from './TopBar';
import { BookmarkListCard } from './BookmarkListCard';
import { BoardModal, BookmarkModal, ListModal, SettingsModal } from './Modals';
import { UndoToast } from './UndoToast';

function DroppableColumn({
  colIndex,
  listIds,
  children,
}: {
  colIndex: number;
  listIds: string[];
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
        className={`flex flex-col gap-4 min-w-0 min-h-[120px] rounded-xl transition-colors ${
          isOver ? 'bg-blue-50/50 dark:bg-blue-950/20' : ''
        }`}
      >
        {children}
      </div>
    </SortableContext>
  );
}

interface WorkspaceViewProps {
  user: UserPublic;
  backendVersion: string;
  onThemeChange: (theme: UserConfig['theme']) => void;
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
  | { kind: 'settings' };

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
  backendVersion,
  onThemeChange,
  onLogout,
}: WorkspaceViewProps) {
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [etag, setEtag] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const [undoAction, setUndoAction] = useState<UndoAction | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const loadWorkspace = useCallback(
    async (currentEtag?: string | null) => {
      try {
        const res = await workspaceApi.getWorkspace(currentEtag);
        if (!res.notModified && res.workspace) {
          setWorkspace(res.workspace);
          setEtag(res.etag);
          onThemeChange(res.workspace.config.theme);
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

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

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

  async function handleUpdateConfig(patch: Partial<UserConfig>) {
    if (!workspace) return;
    const { config } = await workspaceApi.updateConfig(patch);
    setWorkspace((prev) => (prev ? { ...prev, config } : prev));
    onThemeChange(config.theme);
  }

  async function handleToggleTheme() {
    if (!workspace) return;
    const nextTheme = workspace.config.theme === 'dark' ? 'light' : 'dark';
    await handleUpdateConfig({ theme: nextTheme });
  }

  function handleSearchSubmit() {
    if (!workspace || !searchQuery.trim()) return;
    const url = workspace.config.searchEngine.urlTemplate.replace(
      '%s',
      encodeURIComponent(searchQuery.trim()),
    );
    window.open(url, '_blank', 'noopener,noreferrer');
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

  async function handleSaveItem(data: { title: string; url: string; icon: IconConfig }) {
    if (!workspace) return;
    if (modal.kind === 'add-item') {
      const target = workspace.lists[modal.listId];
      if (!target) return;
      const newItem: BookmarkItem = {
        id: crypto.randomUUID(),
        ...data,
      };
      const { list } = await workspaceApi.updateList(target.id, {
        items: [...target.items, newItem],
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
    const nextItems = target.items.filter((it) => it.id !== item.id);
    const { list } = await workspaceApi.updateList(listId, { items: nextItems });
    setWorkspace((prev) => (prev ? { ...prev, lists: { ...prev.lists, [list.id]: list } } : prev));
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
  }

  async function handleDragEnd(event: DragEndEvent) {
    if (!workspace || !activeBoard || !event.over) return;
    const activeRaw = String(event.active.id);
    const overRaw = String(event.over.id);
    if (activeRaw === overRaw) return;

    const parsedActive = parseDndId(activeRaw);

    if (parsedActive.kind === 'list') {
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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      <TopBar
        username={user.username}
        config={workspace.config}
        activeBoard={activeBoard}
        searchQuery={searchQuery}
        searchInputRef={searchInputRef}
        onSearchChange={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        onSelectBoard={(boardId) => void handleUpdateConfig({ activeBoardId: boardId })}
        onAddBoard={() => setModal({ kind: 'add-board' })}
        onRenameBoard={(board) => setModal({ kind: 'edit-board', board })}
        onDeleteBoard={(board) => void handleDeleteBoard(board)}
        onAddQuickLink={() => setModal({ kind: 'add-quicklink' })}
        onEditQuickLink={(quickLink) => setModal({ kind: 'edit-quicklink', quickLink })}
        onDeleteQuickLink={(ql) => void handleDeleteQuickLink(ql)}
        onReorderQuickLinks={(nextQuickLinks) => {
          setWorkspace((prev) =>
            prev ? { ...prev, config: { ...prev.config, quickLinks: nextQuickLinks } } : prev,
          );
          void handleUpdateConfig({ quickLinks: nextQuickLinks });
        }}
        onAddList={() => setModal({ kind: 'add-list', columnIndex: 0 })}
        onToggleTheme={() => void handleToggleTheme()}
        onOpenSettings={() => setModal({ kind: 'settings' })}
        onLogout={onLogout}
      />

      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 py-5">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragEnd={(event) => void handleDragEnd(event)}
        >
          <div className={`grid ${gridClass} gap-4 items-start`}>
            {activeBoard.columns.map((columnListIds, colIndex) => (
              <DroppableColumn key={colIndex} colIndex={colIndex} listIds={columnListIds}>
                {columnListIds.map((listId) => {
                  const list = workspace.lists[listId];
                  if (!list) return null;

                  const filteredItems = normalizedQuery
                    ? list.items.filter(
                        (item) =>
                          item.title.toLowerCase().includes(normalizedQuery) ||
                          item.url.toLowerCase().includes(normalizedQuery) ||
                          list.title.toLowerCase().includes(normalizedQuery),
                      )
                    : list.items;

                  if (
                    normalizedQuery &&
                    filteredItems.length === 0 &&
                    !list.title.toLowerCase().includes(normalizedQuery)
                  ) {
                    return null;
                  }

                  return (
                    <BookmarkListCard
                      key={list.id}
                      list={list}
                      items={filteredItems}
                      openInNewTab={workspace.config.openLinksInNewTab}
                      dndDisabled={Boolean(normalizedQuery)}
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
                      onEditList={() => setModal({ kind: 'edit-list', list })}
                      onDeleteList={() => void handleDeleteList(list)}
                      onAddItem={() => setModal({ kind: 'add-item', listId: list.id })}
                      onEditItem={(item) => setModal({ kind: 'edit-item', listId: list.id, item })}
                      onDeleteItem={(item) => void handleDeleteItem(list.id, item)}
                    />
                  );
                })}
              </DroppableColumn>
            ))}
          </div>
        </DndContext>
      </main>

      {(modal.kind === 'add-list' || modal.kind === 'edit-list') && (
        <ListModal
          mode={modal.kind === 'add-list' ? 'add' : 'edit'}
          initialTitle={modal.kind === 'edit-list' ? modal.list.title : ''}
          initialColor={modal.kind === 'edit-list' ? modal.list.color : '#3b82f6'}
          initialIcon={modal.kind === 'edit-list' ? modal.list.icon : { type: 'auto', value: '' }}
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
          onSave={(data) => void handleSaveQuickLink(data)}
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
          onSave={(patch) => void handleUpdateConfig(patch)}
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
