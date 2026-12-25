import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { BookmarkItem, BookmarkList } from '@sbm/shared';
import { ItemIcon } from './ItemIcon';

interface BookmarkListCardProps {
  list: BookmarkList;
  items: BookmarkItem[];
  openInNewTab: boolean;
  highlightedItemId?: string | null;
  dragHandleProps?: Record<string, unknown>;
  onToggleCollapse: () => void;
  onEditList: () => void;
  onDeleteList: () => void;
  onAddItem: () => void;
  onEditItem: (item: BookmarkItem) => void;
  onDeleteItem: (item: BookmarkItem) => void;
}

export function BookmarkListCard({
  list,
  items,
  openInNewTab,
  highlightedItemId,
  dragHandleProps,
  onToggleCollapse,
  onEditList,
  onDeleteList,
  onAddItem,
  onEditItem,
  onDeleteItem,
}: BookmarkListCardProps) {
  const linkTarget = openInNewTab ? '_blank' : '_self';

  function handleOpenAll() {
    for (const item of items) {
      window.open(item.url, '_blank', 'noopener,noreferrer');
    }
  }

  return (
    <section
      aria-label={list.title}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden"
    >
      {/* List Header */}
      <div className="group flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-1.5 min-w-0">
          {dragHandleProps && (
            <button
              type="button"
              aria-label={`Drag list ${list.title}`}
              className="text-slate-300 dark:text-slate-600 hover:text-slate-500 cursor-grab active:cursor-grabbing"
              {...dragHandleProps}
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
          <h2 className="font-semibold text-sm truncate" style={{ color: list.color }}>
            {list.title}
          </h2>
          <span className="text-[11px] text-slate-400 shrink-0">{items.length}</span>
        </div>

        <div className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100 transition-opacity shrink-0">
          <button
            type="button"
            aria-label={`Add bookmark to ${list.title}`}
            onClick={onAddItem}
            title="Add bookmark"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          {items.length > 0 && (
            <button
              type="button"
              aria-label={`Open all in ${list.title}`}
              onClick={handleOpenAll}
              title="Open all links"
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label={`Edit list ${list.title}`}
            onClick={onEditList}
            title="Edit list"
            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={`Delete list ${list.title}`}
            onClick={onDeleteList}
            title="Delete list"
            className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/50 text-slate-500 hover:text-red-600 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Items */}
      {!list.collapsed && (
        <ul className="divide-y divide-slate-50 dark:divide-slate-800/50 py-1 min-h-[2rem]">
          {items.length === 0 ? (
            <li className="px-3 py-2 text-xs text-slate-400 italic">No bookmarks yet</li>
          ) : (
            items.map((item) => {
              const isHighlighted = highlightedItemId === item.id;
              return (
                <li
                  key={item.id}
                  className={`group/item flex items-center justify-between gap-2 px-3 py-1.5 text-sm transition-colors ${
                    isHighlighted
                      ? 'bg-blue-50 dark:bg-blue-950/60'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <a
                    href={item.url}
                    target={linkTarget}
                    rel="noopener noreferrer"
                    title={item.url}
                    className="flex items-center gap-2 min-w-0 flex-1 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    <ItemIcon icon={item.icon} title={item.title} url={item.url} size={16} />
                    <span className="truncate">{item.title}</span>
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
            })
          )}
        </ul>
      )}
    </section>
  );
}
