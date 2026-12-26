import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  FlaskConical,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { Board, BookmarkItem, BookmarkList, IconConfig, QuickLink } from '@sbm/shared';
import {
  computeItemMove,
  computeListMove,
  makeColDndId,
  makeListDndId,
  parseDndId,
  sbmCollisionDetection,
} from '../utils/dndHelpers';
import { BookmarkListCard } from './BookmarkListCard';
import { HelpDocsModal } from './HelpDocsModal';
import { ItemIcon } from './ItemIcon';
import { BookmarkModal, ListModal } from './Modals';

const MAX_DEMO_NEW_LINKS = 10;

interface DemoState {
  boards: Board[];
  activeBoardId: string;
  lists: Record<string, BookmarkList>;
  quickLinks: QuickLink[];
  addedLinksCount: number;
}

function createInitialDemoState(): DemoState {
  const lists: Record<string, BookmarkList> = {
    'demo-list-daily': {
      id: 'demo-list-daily',
      title: 'Daily Essentials',
      color: '#3b82f6',
      icon: { type: 'emoji', value: '⭐' },
      collapsed: false,
      items: [
        {
          id: 'demo-item-gh',
          title: 'GitHub',
          url: 'https://github.com',
          icon: { type: 'auto', value: '' },
          tags: ['code'],
        },
        {
          id: 'demo-item-wiki',
          title: 'Wikipedia',
          url: 'https://www.wikipedia.org',
          icon: { type: 'auto', value: '' },
          tags: ['reference'],
        },
        {
          id: 'demo-item-ddg',
          title: 'DuckDuckGo',
          url: 'https://duckduckgo.com',
          icon: { type: 'auto', value: '' },
        },
      ],
    },
    'demo-list-news': {
      id: 'demo-list-news',
      title: 'Tech & Reading',
      color: '#10b981',
      icon: { type: 'emoji', value: '📰' },
      collapsed: false,
      items: [
        {
          id: 'demo-item-hn',
          title: 'Hacker News',
          url: 'https://news.ycombinator.com',
          icon: { type: 'auto', value: '' },
          tags: ['news'],
        },
        {
          id: 'demo-item-mdn',
          title: 'MDN Web Docs',
          url: 'https://developer.mozilla.org',
          icon: { type: 'auto', value: '' },
          tags: ['docs', 'web'],
          notes: 'HTML, CSS, and JavaScript reference',
        },
        {
          id: 'demo-item-lobsters',
          title: 'Lobsters',
          url: 'https://lobste.rs',
          icon: { type: 'auto', value: '' },
        },
      ],
    },
    'demo-list-selfhost': {
      id: 'demo-list-selfhost',
      title: 'Self-Hosting',
      color: '#8b5cf6',
      icon: { type: 'emoji', value: '🐳' },
      collapsed: false,
      items: [
        {
          id: 'demo-item-sbm',
          title: 'SimpleBookmarkManager',
          url: 'https://github.com/seehase/simple-bookmark-manager',
          icon: { type: 'lucide', value: 'bookmark' },
          tags: ['sbm', 'oss'],
          notes: 'Source code, Docker setup & documentation',
        },
        {
          id: 'demo-item-docker',
          title: 'Docker Docs',
          url: 'https://docs.docker.com',
          icon: { type: 'auto', value: '' },
          tags: ['containers'],
        },
      ],
    },
    'demo-list-dev': {
      id: 'demo-list-dev',
      title: 'Frontend & Tools',
      color: '#f59e0b',
      icon: { type: 'emoji', value: '🛠️' },
      collapsed: false,
      items: [
        {
          id: 'demo-item-react',
          title: 'React Documentation',
          url: 'https://react.dev',
          icon: { type: 'auto', value: '' },
          tags: ['react'],
        },
        {
          id: 'demo-item-ts',
          title: 'TypeScript Handbook',
          url: 'https://www.typescriptlang.org/docs/',
          icon: { type: 'auto', value: '' },
          tags: ['ts'],
        },
      ],
    },
  };

  const boards: Board[] = [
    {
      id: 'demo-board-home',
      title: 'Home',
      columns: [['demo-list-daily'], ['demo-list-news'], ['demo-list-selfhost']],
    },
    {
      id: 'demo-board-dev',
      title: 'Developer',
      columns: [['demo-list-dev'], [], []],
    },
  ];

  const quickLinks: QuickLink[] = [
    {
      id: 'demo-ql-1',
      title: 'GitHub',
      url: 'https://github.com',
      icon: { type: 'auto', value: '' },
    },
    {
      id: 'demo-ql-2',
      title: 'MDN Docs',
      url: 'https://developer.mozilla.org',
      icon: { type: 'auto', value: '' },
    },
    {
      id: 'demo-ql-3',
      title: 'SBM Repo',
      url: 'https://github.com/seehase/simple-bookmark-manager',
      icon: { type: 'lucide', value: 'bookmark' },
    },
  ];

  return {
    boards,
    activeBoardId: 'demo-board-home',
    lists,
    quickLinks,
    addedLinksCount: 0,
  };
}

function DemoColumn({
  colIndex,
  listIds,
  isDraggingList,
  children,
}: {
  colIndex: number;
  listIds: string[];
  isDraggingList: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: makeColDndId(colIndex) });
  return (
    <div
      ref={setNodeRef}
      className={`space-y-4 min-h-[160px] rounded-xl transition-colors ${
        isOver && isDraggingList
          ? 'bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-dashed ring-blue-400 p-2'
          : isDraggingList
            ? 'bg-slate-100/50 dark:bg-slate-900/40 ring-1 ring-dashed ring-slate-300 dark:ring-slate-700 p-2'
            : ''
      }`}
    >
      <SortableContext
        items={listIds.map((id) => makeListDndId(id))}
        strategy={verticalListSortingStrategy}
      >
        {children}
      </SortableContext>
    </div>
  );
}

interface DemoWorkspaceProps {
  onExitDemo: () => void;
}

export function DemoWorkspace({ onExitDemo }: DemoWorkspaceProps) {
  const [state, setState] = useState<DemoState>(() => createInitialDemoState());
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [docsOpen, setDocsOpen] = useState(false);

  const [bookmarkModal, setBookmarkModal] = useState<
    { mode: 'add'; listId: string } | { mode: 'edit'; listId: string; item: BookmarkItem } | null
  >(null);
  const [listModal, setListModal] = useState<
    { mode: 'add' } | { mode: 'edit'; list: BookmarkList } | null
  >(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const activeBoard = state.boards.find((b) => b.id === state.activeBoardId) ?? state.boards[0];
  const remainingLinks = MAX_DEMO_NEW_LINKS - state.addedLinksCount;
  const activeDragParsed = activeDragId ? parseDndId(activeDragId) : null;
  const isDraggingList = activeDragParsed?.kind === 'list';

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredItemsByList = useMemo(() => {
    const out: Record<string, BookmarkItem[]> = {};
    for (const [id, list] of Object.entries(state.lists)) {
      out[id] = normalizedQuery
        ? list.items.filter(
            (it) =>
              it.title.toLowerCase().includes(normalizedQuery) ||
              it.url.toLowerCase().includes(normalizedQuery) ||
              (it.notes && it.notes.toLowerCase().includes(normalizedQuery)) ||
              (it.tags && it.tags.some((t) => t.toLowerCase().includes(normalizedQuery))),
          )
        : list.items;
    }
    return out;
  }, [state.lists, normalizedQuery]);

  function handleResetDemo() {
    setState(createInitialDemoState());
    setSearchQuery('');
    setNotice('Demo board reset to initial example.');
  }

  function handleOpenAddBookmark(listId: string) {
    if (state.addedLinksCount >= MAX_DEMO_NEW_LINKS) {
      setNotice(
        `Demo limit reached (${MAX_DEMO_NEW_LINKS}/${MAX_DEMO_NEW_LINKS} new links). Reset the demo or create an account for unlimited bookmarks.`,
      );
      return;
    }
    setNotice(null);
    setBookmarkModal({ mode: 'add', listId });
  }

  function handleSaveBookmark(data: {
    title: string;
    url: string;
    icon: IconConfig;
    notes?: string;
    tags?: string[];
  }) {
    if (!bookmarkModal) return;
    if (bookmarkModal.mode === 'add') {
      if (state.addedLinksCount >= MAX_DEMO_NEW_LINKS) {
        setNotice(`Demo limit reached (${MAX_DEMO_NEW_LINKS}/${MAX_DEMO_NEW_LINKS} new links).`);
        setBookmarkModal(null);
        return;
      }
      const newItem: BookmarkItem = {
        id: `demo-item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: data.title,
        url: data.url,
        icon: data.icon,
        notes: data.notes,
        tags: data.tags,
      };
      setState((prev) => {
        const target = prev.lists[bookmarkModal.listId];
        if (!target) return prev;
        return {
          ...prev,
          addedLinksCount: prev.addedLinksCount + 1,
          lists: {
            ...prev.lists,
            [target.id]: { ...target, items: [...target.items, newItem] },
          },
        };
      });
    } else {
      setState((prev) => {
        const target = prev.lists[bookmarkModal.listId];
        if (!target) return prev;
        return {
          ...prev,
          lists: {
            ...prev.lists,
            [target.id]: {
              ...target,
              items: target.items.map((it) =>
                it.id === bookmarkModal.item.id
                  ? {
                      ...it,
                      title: data.title,
                      url: data.url,
                      icon: data.icon,
                      notes: data.notes,
                      tags: data.tags,
                    }
                  : it,
              ),
            },
          },
        };
      });
    }
    setBookmarkModal(null);
  }

  function handleDeleteBookmark(listId: string, itemId: string) {
    setState((prev) => {
      const target = prev.lists[listId];
      if (!target) return prev;
      return {
        ...prev,
        lists: {
          ...prev.lists,
          [listId]: { ...target, items: target.items.filter((it) => it.id !== itemId) },
        },
      };
    });
  }

  function handleSaveList(data: { title: string; color: string; icon: IconConfig }) {
    if (!listModal) return;
    if (listModal.mode === 'add') {
      const newId = `demo-list-${Date.now()}`;
      const newList: BookmarkList = {
        id: newId,
        title: data.title,
        color: data.color,
        icon: data.icon,
        collapsed: false,
        items: [],
      };
      setState((prev) => ({
        ...prev,
        lists: { ...prev.lists, [newId]: newList },
        boards: prev.boards.map((b) =>
          b.id === prev.activeBoardId
            ? {
                ...b,
                columns: b.columns.map((col, idx) => (idx === 0 ? [newId, ...col] : col)),
              }
            : b,
        ),
      }));
    } else {
      setState((prev) => {
        const target = prev.lists[listModal.list.id];
        if (!target) return prev;
        return {
          ...prev,
          lists: {
            ...prev.lists,
            [target.id]: { ...target, title: data.title, color: data.color, icon: data.icon },
          },
        };
      });
    }
    setListModal(null);
  }

  function handleDeleteList(listId: string) {
    setState((prev) => {
      const nextLists = { ...prev.lists };
      delete nextLists[listId];
      return {
        ...prev,
        lists: nextLists,
        boards: prev.boards.map((b) => ({
          ...b,
          columns: b.columns.map((col) => col.filter((id) => id !== listId)),
        })),
      };
    });
  }

  function handleToggleCollapse(listId: string) {
    setState((prev) => {
      const target = prev.lists[listId];
      if (!target) return prev;
      return {
        ...prev,
        lists: {
          ...prev.lists,
          [listId]: { ...target, collapsed: !target.collapsed },
        },
      };
    });
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;
    const activeRaw = String(active.id);
    const overRaw = String(over.id);
    if (activeRaw === overRaw) return;

    const parsed = parseDndId(activeRaw);
    if (parsed.kind === 'list') {
      const nextCols = computeListMove(activeBoard.columns, parsed.listId, overRaw);
      if (!nextCols) return;
      setState((prev) => ({
        ...prev,
        boards: prev.boards.map((b) => (b.id === activeBoard.id ? { ...b, columns: nextCols } : b)),
      }));
    } else if (parsed.kind === 'item') {
      const plan = computeItemMove(state.lists, parsed.listId, parsed.itemId, overRaw);
      if (!plan) return;
      setState((prev) => ({ ...prev, lists: plan.nextLists }));
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950">
      {/* Demo sandbox banner */}
      <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 py-2 text-xs text-amber-950 dark:text-amber-200">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Interactive Demo Sandbox</strong> — Try drag &amp; drop, search, and adding up
              to <strong>{MAX_DEMO_NEW_LINKS}</strong> links (
              <span data-testid="demo-link-counter">
                {state.addedLinksCount}/{MAX_DEMO_NEW_LINKS} added
              </span>
              ). Uploads disabled; resets automatically on page reload.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Demo
            </button>
            <button
              type="button"
              onClick={() => setDocsOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Docs
            </button>
            <button
              type="button"
              onClick={onExitDemo}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Welcome
            </button>
          </div>
        </div>
      </div>

      {/* Demo Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <div className="p-1.5 rounded-lg bg-blue-600 text-white">
                <Bookmark className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm tracking-tight">SBM Demo</span>
            </div>
            <nav className="flex items-center gap-1" aria-label="Demo boards">
              {state.boards.map((board) => (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => setState((prev) => ({ ...prev, activeBoardId: board.id }))}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    board.id === activeBoard.id
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-1 ring-blue-200 dark:ring-blue-800'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {board.title}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Filter demo bookmarks"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter demo links..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs w-44 sm:w-56 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setListModal({ mode: 'add' })}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New List
            </button>
          </div>
        </div>

        {/* Quick Links bar */}
        <div className="border-t border-slate-100 dark:border-slate-800/80 px-4 py-1.5 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
              Quick Links
            </span>
            {state.quickLinks.map((ql) => (
              <a
                key={ql.id}
                href={ql.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 hover:border-blue-400 shrink-0"
              >
                <ItemIcon icon={ql.icon} title={ql.title} url={ql.url} size={14} />
                <span>{ql.title}</span>
              </a>
            ))}
          </div>
        </div>
      </header>

      {/* Notice toast */}
      {notice && (
        <div role="status" className="max-w-7xl w-full mx-auto px-4 pt-3">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-3 py-2 text-xs text-blue-900 dark:text-blue-200">
            <span>{notice}</span>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setNotice(null)}
              className="p-0.5 text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Board Columns */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5">
        <DndContext
          sensors={sensors}
          collisionDetection={sbmCollisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            {activeBoard.columns.map((colListIds, colIdx) => (
              <DemoColumn
                key={colIdx}
                colIndex={colIdx}
                listIds={colListIds}
                isDraggingList={isDraggingList}
              >
                {colListIds.map((listId) => {
                  const list = state.lists[listId];
                  if (!list) return null;
                  const items = filteredItemsByList[listId] ?? [];
                  return (
                    <BookmarkListCard
                      key={list.id}
                      list={list}
                      items={items}
                      openInNewTab={true}
                      onToggleCollapse={() => handleToggleCollapse(list.id)}
                      onEditList={() => setListModal({ mode: 'edit', list })}
                      onDeleteList={() => handleDeleteList(list.id)}
                      onAddItem={() => handleOpenAddBookmark(list.id)}
                      onEditItem={(item) =>
                        setBookmarkModal({ mode: 'edit', listId: list.id, item })
                      }
                      onDeleteItem={(item) => handleDeleteBookmark(list.id, item.id)}
                    />
                  );
                })}
              </DemoColumn>
            ))}
          </div>

          <DragOverlay>
            {activeDragParsed?.kind === 'list' && state.lists[activeDragParsed.listId] && (
              <div className="rounded-xl border border-blue-400 bg-white dark:bg-slate-900 px-3 py-2 shadow-xl text-sm font-semibold">
                {state.lists[activeDragParsed.listId].title}
              </div>
            )}
            {activeDragParsed?.kind === 'item' && (
              <div className="rounded-lg border border-blue-400 bg-white dark:bg-slate-900 px-3 py-1.5 shadow-xl text-xs font-medium">
                {state.lists[activeDragParsed.listId]?.items.find(
                  (it) => it.id === activeDragParsed.itemId,
                )?.title ?? 'Bookmark'}
              </div>
            )}
          </DragOverlay>
        </DndContext>

        <p className="mt-6 text-center text-xs text-slate-400">
          {remainingLinks > 0
            ? `You can add ${remainingLinks} more demo ${remainingLinks === 1 ? 'link' : 'links'} in this session.`
            : 'Demo link limit reached (10/10). Reset Demo or create an account to save unlimited bookmarks.'}
        </p>
      </main>

      {bookmarkModal && (
        <BookmarkModal
          mode={bookmarkModal.mode}
          initialTitle={bookmarkModal.mode === 'edit' ? bookmarkModal.item.title : ''}
          initialUrl={bookmarkModal.mode === 'edit' ? bookmarkModal.item.url : ''}
          initialIcon={
            bookmarkModal.mode === 'edit' ? bookmarkModal.item.icon : { type: 'auto', value: '' }
          }
          initialNotes={bookmarkModal.mode === 'edit' ? bookmarkModal.item.notes : ''}
          initialTags={bookmarkModal.mode === 'edit' ? bookmarkModal.item.tags : []}
          allowUpload={false}
          onSave={handleSaveBookmark}
          onClose={() => setBookmarkModal(null)}
        />
      )}

      {listModal && (
        <ListModal
          mode={listModal.mode}
          initialTitle={listModal.mode === 'edit' ? listModal.list.title : ''}
          initialColor={listModal.mode === 'edit' ? listModal.list.color : '#3b82f6'}
          initialIcon={
            listModal.mode === 'edit' ? listModal.list.icon : { type: 'auto', value: '' }
          }
          allowUpload={false}
          onSave={handleSaveList}
          onClose={() => setListModal(null)}
        />
      )}

      {docsOpen && <HelpDocsModal onClose={() => setDocsOpen(false)} />}
    </div>
  );
}
