import { type CollisionDetection, closestCenter, pointerWithin } from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import type { Board, BookmarkList, QuickLink } from '@sbm/shared';

export type ParsedDndId =
  | { kind: 'item'; listId: string; itemId: string }
  | { kind: 'list'; listId: string }
  | { kind: 'col'; colIndex: number }
  | { kind: 'ql'; quickLinkId: string }
  | { kind: 'ql-dropzone' }
  | { kind: 'board'; boardId: string }
  | { kind: 'trash'; entryType: 'bookmark' | 'list'; entryId: string }
  | { kind: 'unknown' };

export const QL_DROPZONE_DND_ID = 'ql-dropzone';

export function makeItemDndId(listId: string, itemId: string): string {
  return `item:${listId}:${itemId}`;
}

export function makeListDndId(listId: string): string {
  return `list:${listId}`;
}

export function makeColDndId(colIndex: number): string {
  return `col:${colIndex}`;
}

export function makeQuickLinkDndId(quickLinkId: string): string {
  return `ql:${quickLinkId}`;
}

export function makeTrashDndId(entryType: 'bookmark' | 'list', entryId: string): string {
  return `trash:${entryType}:${entryId}`;
}

export function parseDndId(raw: string): ParsedDndId {
  if (raw.startsWith('item:')) {
    const parts = raw.split(':');
    if (parts.length === 3) {
      return { kind: 'item', listId: parts[1], itemId: parts[2] };
    }
  } else if (raw.startsWith('list:')) {
    return { kind: 'list', listId: raw.slice(5) };
  } else if (raw.startsWith('col:')) {
    const colIndex = Number(raw.slice(4));
    if (Number.isInteger(colIndex) && colIndex >= 0) {
      return { kind: 'col', colIndex };
    }
  } else if (raw === QL_DROPZONE_DND_ID) {
    return { kind: 'ql-dropzone' };
  } else if (raw.startsWith('board:')) {
    return { kind: 'board', boardId: raw.slice(6) };
  } else if (raw.startsWith('ql:')) {
    return { kind: 'ql', quickLinkId: raw.slice(3) };
  } else if (raw.startsWith('trash:')) {
    const parts = raw.split(':');
    if (parts.length === 3 && (parts[1] === 'bookmark' || parts[1] === 'list')) {
      return { kind: 'trash', entryType: parts[1], entryId: parts[2] };
    }
  }
  return { kind: 'unknown' };
}

/**
 * Computes new column arrays when dragging a list within a column or across columns.
 */
export function computeListMove(
  columns: string[][],
  activeListId: string,
  overRawId: string,
): string[][] | null {
  const sourceColIdx = columns.findIndex((col) => col.includes(activeListId));
  if (sourceColIdx === -1) return null;

  const over = parseDndId(overRawId);
  let targetColIdx: number;
  let targetRowIdx: number;

  if (over.kind === 'col') {
    targetColIdx = over.colIndex;
    targetRowIdx = columns[targetColIdx]?.length ?? 0;
  } else if (over.kind === 'list') {
    if (over.listId === activeListId) return null;
    targetColIdx = columns.findIndex((col) => col.includes(over.listId));
    if (targetColIdx === -1) return null;
    targetRowIdx = columns[targetColIdx].indexOf(over.listId);
  } else if (over.kind === 'item') {
    targetColIdx = columns.findIndex((col) => col.includes(over.listId));
    if (targetColIdx === -1) return null;
    targetRowIdx = columns[targetColIdx].indexOf(over.listId);
  } else {
    return null;
  }

  if (targetColIdx < 0 || targetColIdx >= columns.length) return null;

  const next = columns.map((col) => [...col]);

  if (sourceColIdx === targetColIdx) {
    const oldIdx = next[sourceColIdx].indexOf(activeListId);
    const clampedTarget = Math.min(targetRowIdx, next[sourceColIdx].length - 1);
    if (oldIdx === clampedTarget) return null;
    next[sourceColIdx] = arrayMove(next[sourceColIdx], oldIdx, clampedTarget);
    return next;
  }

  next[sourceColIdx] = next[sourceColIdx].filter((id) => id !== activeListId);
  const clamped = Math.max(0, Math.min(targetRowIdx, next[targetColIdx].length));
  next[targetColIdx].splice(clamped, 0, activeListId);
  return next;
}

export interface ItemMovePlan {
  sourceListId: string;
  targetListId: string;
  itemId: string;
  targetIndex: number;
  nextLists: Record<string, BookmarkList>;
}

/**
 * Computes optimistic state and backend payload when dragging a bookmark item
 * within a list or across two different lists (including empty lists).
 */
export function computeItemMove(
  lists: Record<string, BookmarkList>,
  sourceListId: string,
  itemId: string,
  overRawId: string,
): ItemMovePlan | null {
  const sourceList = lists[sourceListId];
  if (!sourceList) return null;

  const sourceIdx = sourceList.items.findIndex((it) => it.id === itemId);
  if (sourceIdx === -1) return null;

  const over = parseDndId(overRawId);
  let targetListId: string;
  let targetIndex: number;

  if (over.kind === 'item') {
    targetListId = over.listId;
    const targetList = lists[targetListId];
    if (!targetList) return null;
    const overIdx = targetList.items.findIndex((it) => it.id === over.itemId);
    if (overIdx === -1) return null;
    if (sourceListId === targetListId && sourceIdx === overIdx) return null;
    targetIndex = overIdx;
  } else if (over.kind === 'list') {
    targetListId = over.listId;
    const targetList = lists[targetListId];
    if (!targetList) return null;
    if (sourceListId === targetListId) return null;
    targetIndex = targetList.items.length;
  } else {
    return null;
  }

  if (sourceListId === targetListId) {
    const reordered = arrayMove(sourceList.items, sourceIdx, targetIndex);
    return {
      sourceListId,
      targetListId,
      itemId,
      targetIndex,
      nextLists: {
        ...lists,
        [sourceListId]: { ...sourceList, items: reordered },
      },
    };
  }

  const targetList = lists[targetListId];
  const nextSourceItems = sourceList.items.filter((it) => it.id !== itemId);
  const movedItem = sourceList.items[sourceIdx];
  const nextTargetItems = [...targetList.items];
  const clamped = Math.max(0, Math.min(targetIndex, nextTargetItems.length));
  nextTargetItems.splice(clamped, 0, movedItem);

  return {
    sourceListId,
    targetListId,
    itemId,
    targetIndex: clamped,
    nextLists: {
      ...lists,
      [sourceListId]: { ...sourceList, items: nextSourceItems },
      [targetListId]: { ...targetList, items: nextTargetItems },
    },
  };
}

export function makeBoardDndId(boardId: string): string {
  return `board:${boardId}`;
}

export function computeBoardReorder(
  boards: Board[],
  activeRawId: string,
  overRawId: string,
): Board[] | null {
  if (!activeRawId.startsWith('board:') || !overRawId.startsWith('board:')) return null;
  const activeId = activeRawId.slice(6);
  const overId = overRawId.slice(6);
  if (activeId === overId) return null;
  const fromIdx = boards.findIndex((b) => b.id === activeId);
  const toIdx = boards.findIndex((b) => b.id === overId);
  if (fromIdx === -1 || toIdx === -1) return null;
  return arrayMove(boards, fromIdx, toIdx);
}

export function computeQuickLinkReorder(
  quickLinks: QuickLink[],
  activeRawId: string,
  overRawId: string,
): QuickLink[] | null {
  const active = parseDndId(activeRawId);
  const over = parseDndId(overRawId);
  if (active.kind !== 'ql' || over.kind !== 'ql') return null;
  if (active.quickLinkId === over.quickLinkId) return null;

  const oldIdx = quickLinks.findIndex((q) => q.id === active.quickLinkId);
  const newIdx = quickLinks.findIndex((q) => q.id === over.quickLinkId);
  if (oldIdx === -1 || newIdx === -1) return null;

  return arrayMove(quickLinks, oldIdx, newIdx);
}

/**
 * Type-aware collision detection for nested board/column/list/item Drag & Drop:
 * - When dragging a list: ignores all bookmark item droppables and self, prefers exact
 *   pointer hit on another list over its parent column, and falls back cleanly to empty
 *   columns or closestCenter when scrolling/in gaps.
 * - When dragging a bookmark item: ignores column droppables, prefers exact pointer hit
 *   on another bookmark item, and falls back to list droppables (including empty lists).
 */
export const sbmCollisionDetection: CollisionDetection = (args) => {
  const activeRaw = String(args.active.id);
  const activeParsed = parseDndId(activeRaw);

  if (activeParsed.kind === 'board') {
    const validContainers = args.droppableContainers.filter(
      (container) => parseDndId(String(container.id)).kind === 'board',
    );
    return closestCenter({ ...args, droppableContainers: validContainers });
  }

  if (activeParsed.kind === 'ql') {
    const validContainers = args.droppableContainers.filter(
      (container) => parseDndId(String(container.id)).kind === 'ql',
    );
    return closestCenter({ ...args, droppableContainers: validContainers });
  }

  if (
    activeParsed.kind === 'list' ||
    (activeParsed.kind === 'trash' && activeParsed.entryType === 'list')
  ) {
    const validContainers = args.droppableContainers.filter((container) => {
      const id = String(container.id);
      if (id === activeRaw) return false;
      const parsed = parseDndId(id);
      return (
        parsed.kind === 'list' ||
        parsed.kind === 'col' ||
        (activeParsed.kind === 'list' && parsed.kind === 'board')
      );
    });

    const filteredArgs = { ...args, droppableContainers: validContainers };
    const pointerHits = pointerWithin(filteredArgs);
    if (pointerHits.length > 0) {
      const boardHits = pointerHits.filter((c) => parseDndId(String(c.id)).kind === 'board');
      if (boardHits.length > 0) return boardHits;
      const listHits = pointerHits.filter((c) => parseDndId(String(c.id)).kind === 'list');
      if (listHits.length > 0) return listHits;
      return pointerHits;
    }

    return closestCenter(filteredArgs);
  }

  if (
    activeParsed.kind === 'item' ||
    (activeParsed.kind === 'trash' && activeParsed.entryType === 'bookmark')
  ) {
    const validContainers = args.droppableContainers.filter((container) => {
      const parsed = parseDndId(String(container.id));
      return (
        parsed.kind === 'item' ||
        parsed.kind === 'list' ||
        (activeParsed.kind === 'item' && (parsed.kind === 'ql-dropzone' || parsed.kind === 'ql'))
      );
    });

    const filteredArgs = { ...args, droppableContainers: validContainers };
    const pointerHits = pointerWithin(filteredArgs);
    if (pointerHits.length > 0) {
      const qlHits = pointerHits.filter((c) => {
        const k = parseDndId(String(c.id)).kind;
        return k === 'ql-dropzone' || k === 'ql';
      });
      if (qlHits.length > 0) return qlHits;
      const itemHits = pointerHits.filter((c) => parseDndId(String(c.id)).kind === 'item');
      if (itemHits.length > 0) return itemHits;
      return pointerHits;
    }

    return closestCenter(filteredArgs);
  }

  return closestCenter(args);
};
