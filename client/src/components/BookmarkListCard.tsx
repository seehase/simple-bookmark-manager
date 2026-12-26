import { useEffect, useRef, useState } from 'react';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { BookmarkItem, BookmarkList, FontSizeOption } from '@sbm/shared';
import { makeItemDndId, makeListDndId } from '../utils/dndHelpers';
import { ItemIcon } from './ItemIcon';

const TITLE_SIZE_CLASS: Record<FontSizeOption, string> = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base',
};

interface BookmarkListCardProps {
  list: BookmarkList;
  items: BookmarkItem[];
  openInNewTab: boolean;
  showBorders?: boolean;
  listTitleSize?: FontSizeOption;
  bookmarkTitleSize?: FontSizeOption;
  highlightedItemId?: string | null;
  isDropTarget?: boolean;
  dndDisabled?: boolean;
  itemDndDisabled?: boolean;
  faviconVersion?: number;
  brokenUrls?: Set<string>;
  onToggleCollapse: () => void;
  onTransferList?: () => void;
  onEditList: () => void;
  onDeleteList: () => void;
  onAddItem: () => void;
  onEditItem: (item: BookmarkItem) => void;
  onDeleteItem: (item: BookmarkItem) => void;
}

function SortableBookmarkRow({
  listId,
  item,
  linkTarget,
  fontSizeClass,
  isHighlighted,
  dndDisabled,
  faviconVersion,
  isBroken,
  onEditItem,
  onDeleteItem,
}: {
  listId: string;
  item: BookmarkItem;
  linkTarget: '_blank' | '_self';
  fontSizeClass: string;
  isHighlighted: boolean;
  dndDisabled: boolean;
  faviconVersion: number;
  isBroken: boolean;
  onEditItem: (item: BookmarkItem) => void;
  onDeleteItem: (item: BookmarkItem) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: makeItemDndId(listId, item.id),
    disabled: dndDisabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`group/item flex items-center justify-between gap-1.5 px-2.5 py-1.5 ${fontSizeClass} transition-colors ${
        isHighlighted
          ? 'bg-blue-50 dark:bg-blue-950/60'
          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
      }`}
    >
      {!dndDisabled && (
        <button
          type="button"
          aria-label={`Drag bookmark ${item.title}`}
          className="text-slate-300 dark:text-slate-600 opacity-0 group-hover/item:opacity-100 hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </button>
      )}
      <a
        href={item.url}
        target={linkTarget}
        rel="noopener noreferrer"
        title={
          isBroken
            ? `[Broken link] ${item.url}${item.notes ? ` — ${item.notes}` : ''}`
            : item.notes
              ? `${item.url} — ${item.notes}`
              : item.url
        }
        className={`flex items-center gap-2 min-w-0 flex-1 ${
          isBroken
            ? 'text-red-500/80 dark:text-red-400/80 hover:text-red-600'
            : 'text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400'
        }`}
      >
        <ItemIcon
          icon={item.icon}
          title={item.title}
          url={item.url}
          size={16}
          cacheVersion={faviconVersion}
        />
        <span className="min-w-0 flex-1 flex items-center gap-1.5">
          <span className={`truncate ${isBroken ? 'line-through' : ''}`}>{item.title}</span>
          {item.tags && item.tags.length > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 shrink-0">
              {item.tags.slice(0, 2).map((tag) => (
                <span
                  key={tag}
                  className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-500 dark:text-slate-400"
                >
                  #{tag}
                </span>
              ))}
            </span>
          )}
        </span>
      </a>
      <span className="hidden group-hover/item:inline-flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          aria-label={`Edit bookmark ${item.title}`}
          onClick={() => onEditItem(item)}
          className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
        </button>
        <button
          type="button"
          aria-label={`Delete bookmark ${item.title}`}
          onClick={() => onDeleteItem(item)}
          className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </span>
    </li>
  );
}

export function BookmarkListCard({
  list,
  items,
  openInNewTab,
  showBorders = true,
  listTitleSize = 'md',
  bookmarkTitleSize = 'md',
  highlightedItemId,
  isDropTarget = false,
  dndDisabled = false,
  itemDndDisabled = false,
  faviconVersion = 0,
  brokenUrls,
  onToggleCollapse,
  onTransferList,
  onEditList,
  onDeleteList,
  onAddItem,
  onEditItem,
  onDeleteItem,
}: BookmarkListCardProps) {
  const linkTarget = openInNewTab ? '_blank' : '_self';
  const listTitleClass = TITLE_SIZE_CLASS[listTitleSize];
  const bookmarkTitleClass = TITLE_SIZE_CLASS[bookmarkTitleSize];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: makeListDndId(list.id),
    disabled: dndDisabled,
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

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

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  function handleOpenAll() {
    for (const item of items) {
      window.open(item.url, '_blank', 'noopener,noreferrer');
    }
  }

  return (
    <section
      ref={setNodeRef}
      style={style}
      aria-label={list.title}
      className={`group/card rounded-xl transition-shadow ${
        isDropTarget ? 'ring-2 ring-blue-500 ring-offset-2 dark:ring-offset-slate-950' : ''
      } ${
        showBorders
          ? 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs'
          : 'bg-transparent'
      }`}
    >
      {/* List Header */}
      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 ${
          showBorders ? 'border-b border-slate-100 dark:border-slate-800' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {!dndDisabled && (
            <button
              type="button"
              aria-label={`Drag list ${list.title}`}
              className="text-slate-300 dark:text-slate-600 hover:text-slate-500 cursor-grab active:cursor-grabbing shrink-0"
              {...attributes}
              {...listeners}
            >
              <GripVertical className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            aria-label={list.collapsed ? `Expand ${list.title}` : `Collapse ${list.title}`}
            onClick={onToggleCollapse}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
          >
            {list.collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
          {list.icon?.type !== 'auto' && (
            <ItemIcon icon={list.icon} title={list.title} size={15} color={list.color} />
          )}
          <h2 className={`font-semibold truncate ${listTitleClass}`} style={{ color: list.color }}>
            {list.title}
          </h2>
          <span className="text-[11px] text-slate-400 shrink-0">{items.length}</span>
        </div>

        <div
          className={`flex items-center gap-0.5 transition-opacity shrink-0 ${
            menuOpen
              ? 'opacity-100'
              : 'opacity-0 group-hover/card:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            aria-label={`Add bookmark to ${list.title}`}
            onClick={onAddItem}
            title="Add link"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label={`List actions for ${list.title}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              title="More list actions"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-30"
              >
                {items.length > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    aria-label={`Open all in ${list.title}`}
                    onClick={() => {
                      setMenuOpen(false);
                      handleOpenAll();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                    Open all links
                  </button>
                )}
                {onTransferList && (
                  <button
                    type="button"
                    role="menuitem"
                    aria-label={`Move or copy list ${list.title}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onTransferList();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-slate-400" />
                    Move / Copy
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  aria-label={`Edit list ${list.title}`}
                  onClick={() => {
                    setMenuOpen(false);
                    onEditList();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-400" />
                  Edit List
                </button>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  aria-label={`Delete list ${list.title}`}
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteList();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete List
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Items */}
      {!list.collapsed && (
        <SortableContext
          items={items.map((it) => makeItemDndId(list.id, it.id))}
          strategy={verticalListSortingStrategy}
        >
          <ul className="divide-y divide-slate-50 dark:divide-slate-800/50 py-1 min-h-[2.25rem]">
            {items.length === 0 ? (
              <li className="px-3 py-2 text-xs text-slate-400 italic">
                Drop bookmarks here or click +
              </li>
            ) : (
              items.map((item) => (
                <SortableBookmarkRow
                  key={item.id}
                  listId={list.id}
                  item={item}
                  linkTarget={linkTarget}
                  fontSizeClass={bookmarkTitleClass}
                  isHighlighted={highlightedItemId === item.id}
                  dndDisabled={dndDisabled || itemDndDisabled}
                  faviconVersion={faviconVersion}
                  isBroken={Boolean(brokenUrls?.has(item.url))}
                  onEditItem={onEditItem}
                  onDeleteItem={onDeleteItem}
                />
              ))
            )}
          </ul>
        </SortableContext>
      )}
    </section>
  );
}
