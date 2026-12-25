import { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { GripVertical, RotateCcw, Trash2, X } from 'lucide-react';
import type { TrashEntry } from '@sbm/shared';
import { makeTrashDndId } from '../utils/dndHelpers';
import { ItemIcon } from './ItemIcon';

type TrashFilter = 'all' | 'bookmark' | 'list' | 'board';

function DraggableTrashRow({
  entry,
  busy,
  onRestore,
  onDeletePermanent,
}: {
  entry: TrashEntry;
  busy: boolean;
  onRestore: () => void;
  onDeletePermanent: () => void;
}) {
  const draggable = entry.type === 'bookmark' || entry.type === 'list';
  const dndId = draggable ? makeTrashDndId(entry.type, entry.id) : `trash-static:${entry.id}`;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dndId,
    disabled: !draggable || busy,
  });

  const name =
    entry.type === 'board'
      ? entry.board.title
      : entry.type === 'list'
        ? entry.list.title
        : entry.item.title;

  const detail =
    entry.type === 'board'
      ? `${entry.lists.length} list${entry.lists.length === 1 ? '' : 's'}`
      : entry.type === 'list'
        ? `${entry.list.items.length} bookmark${entry.list.items.length === 1 ? '' : 's'} · from "${entry.sourceBoardTitle}"`
        : `from "${entry.sourceListTitle}"`;

  return (
    <li
      ref={setNodeRef}
      style={{ opacity: isDragging ? 0.35 : 1 }}
      className="py-2.5 flex items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2 min-w-0">
        {draggable ? (
          <button
            type="button"
            aria-label={`Drag ${entry.type} ${name} to restore`}
            title={
              entry.type === 'bookmark'
                ? 'Drag onto any list to restore'
                : 'Drag into any column to restore'
            }
            className="text-slate-400 hover:text-blue-500 cursor-grab active:cursor-grabbing shrink-0"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="w-4 h-4" />
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        {entry.type === 'bookmark' && (
          <ItemIcon
            icon={entry.item.icon}
            title={entry.item.title}
            url={entry.item.url}
            size={15}
          />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
              {entry.type}
            </span>
            <span className="text-xs font-medium truncate text-slate-800 dark:text-slate-100">
              {name}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 truncate">{detail}</p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={onRestore}
          title="Restore"
          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-2 py-1 text-[11px] font-medium cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Restore
        </button>
        <button
          type="button"
          disabled={busy}
          aria-label={`Permanently delete ${name}`}
          onClick={onDeletePermanent}
          title="Delete permanently"
          className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-300 dark:hover:border-red-800 disabled:opacity-50 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </li>
  );
}

export function TrashDrawer({
  items,
  loading,
  busyId,
  onRestore,
  onDeletePermanent,
  onEmpty,
  onClose,
}: {
  items: TrashEntry[];
  loading: boolean;
  busyId: string | null;
  onRestore: (entry: TrashEntry) => void;
  onDeletePermanent: (entryId: string) => void;
  onEmpty: () => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<TrashFilter>('all');

  const filtered = filter === 'all' ? items : items.filter((e) => e.type === filter);

  return (
    <aside
      aria-label="Trash"
      className="fixed right-0 top-14 bottom-0 w-80 sm:w-96 z-40 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Trash2 className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-semibold">Trash ({items.length})</h2>
        </div>
        <button
          type="button"
          aria-label="Close Trash"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 space-y-2">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Drag bookmarks onto any list or drag lists into any column to restore, or click Restore.
        </p>
        <div className="flex gap-1" role="tablist" aria-label="Filter Trash">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'bookmark', label: 'Bookmarks' },
              { id: 'list', label: 'Lists' },
              { id: 'board', label: 'Boards' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-2 py-1 text-[11px] rounded-md font-medium cursor-pointer transition-colors ${
                filter === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4">
        {loading ? (
          <p className="text-xs text-slate-500 py-8 text-center">Loading Trash...</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            {items.length === 0
              ? 'Trash is empty. Deleted bookmarks, lists, and boards appear here.'
              : 'No items in this category.'}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((entry) => (
              <DraggableTrashRow
                key={entry.id}
                entry={entry}
                busy={busyId !== null}
                onRestore={() => onRestore(entry)}
                onDeletePermanent={() => onDeletePermanent(entry.id)}
              />
            ))}
          </ul>
        )}
      </div>

      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <button
          type="button"
          disabled={items.length === 0 || busyId !== null}
          onClick={onEmpty}
          className="rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-40 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:cursor-not-allowed"
        >
          Empty Trash
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          Close
        </button>
      </div>
    </aside>
  );
}
