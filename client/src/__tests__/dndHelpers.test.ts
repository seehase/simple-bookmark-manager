import { describe, expect, it } from 'vitest';
import type { BookmarkList, QuickLink } from '@sbm/shared';
import {
  computeItemMove,
  computeListMove,
  computeQuickLinkReorder,
  makeColDndId,
  makeItemDndId,
  makeListDndId,
  makeQuickLinkDndId,
  parseDndId,
} from '../utils/dndHelpers';

describe('dndHelpers', () => {
  it('parses item, list, column, quicklink, and unknown IDs', () => {
    expect(parseDndId(makeItemDndId('l1', 'i1'))).toEqual({
      kind: 'item',
      listId: 'l1',
      itemId: 'i1',
    });
    expect(parseDndId(makeListDndId('l1'))).toEqual({ kind: 'list', listId: 'l1' });
    expect(parseDndId(makeColDndId(2))).toEqual({ kind: 'col', colIndex: 2 });
    expect(parseDndId(makeQuickLinkDndId('q1'))).toEqual({ kind: 'ql', quickLinkId: 'q1' });
    expect(parseDndId('weird')).toEqual({ kind: 'unknown' });
  });

  it('reorders lists within a column and moves lists across columns (including empty columns)', () => {
    const columns = [['l1', 'l2'], ['l3'], []];

    // Within same column
    const sameCol = computeListMove(columns, 'l1', makeListDndId('l2'));
    expect(sameCol).toEqual([['l2', 'l1'], ['l3'], []]);

    // Across columns onto another list
    const crossCol = computeListMove(columns, 'l2', makeListDndId('l3'));
    expect(crossCol).toEqual([['l1'], ['l2', 'l3'], []]);

    // Into an empty column
    const intoEmpty = computeListMove(columns, 'l3', makeColDndId(2));
    expect(intoEmpty).toEqual([['l1', 'l2'], [], ['l3']]);

    // Dropped onto an item inside another column
    const ontoItem = computeListMove(columns, 'l1', makeItemDndId('l3', 'i9'));
    expect(ontoItem).toEqual([['l2'], ['l1', 'l3'], []]);

    // No-op & invalid targets
    expect(computeListMove(columns, 'l1', makeListDndId('l1'))).toBeNull();
    expect(computeListMove(columns, 'missing', makeListDndId('l2'))).toBeNull();
    expect(computeListMove(columns, 'l1', 'invalid')).toBeNull();
    expect(computeListMove(columns, 'l1', makeColDndId(99))).toBeNull();
  });

  it('reorders items within a list and moves items across lists (including empty lists)', () => {
    const lists: Record<string, BookmarkList> = {
      l1: {
        id: 'l1',
        title: 'L1',
        color: '#3b82f6',
        icon: { type: 'auto', value: '' },
        collapsed: false,
        items: [
          { id: 'i1', title: 'One', url: 'https://one.test', icon: { type: 'auto', value: '' } },
          { id: 'i2', title: 'Two', url: 'https://two.test', icon: { type: 'auto', value: '' } },
        ],
      },
      l2: {
        id: 'l2',
        title: 'L2',
        color: '#10b981',
        icon: { type: 'auto', value: '' },
        collapsed: false,
        items: [],
      },
    };

    // Reorder within L1
    const within = computeItemMove(lists, 'l1', 'i1', makeItemDndId('l1', 'i2'));
    expect(within?.nextLists.l1.items.map((i) => i.id)).toEqual(['i2', 'i1']);

    // Move into empty L2
    const cross = computeItemMove(lists, 'l1', 'i1', makeListDndId('l2'));
    expect(cross?.sourceListId).toBe('l1');
    expect(cross?.targetListId).toBe('l2');
    expect(cross?.targetIndex).toBe(0);
    expect(cross?.nextLists.l1.items.map((i) => i.id)).toEqual(['i2']);
    expect(cross?.nextLists.l2.items.map((i) => i.id)).toEqual(['i1']);

    // No-op & invalid targets
    expect(computeItemMove(lists, 'l1', 'i1', makeItemDndId('l1', 'i1'))).toBeNull();
    expect(computeItemMove(lists, 'l1', 'i1', makeListDndId('l1'))).toBeNull();
    expect(computeItemMove(lists, 'l1', 'i1', makeColDndId(0))).toBeNull();
    expect(computeItemMove(lists, 'missing', 'i1', makeListDndId('l2'))).toBeNull();
    expect(computeItemMove(lists, 'l1', 'missing', makeListDndId('l2'))).toBeNull();
  });

  it('reorders quick links horizontally', () => {
    const qls: QuickLink[] = [
      { id: 'q1', title: 'A', url: 'https://a.test', icon: { type: 'auto', value: '' } },
      { id: 'q2', title: 'B', url: 'https://b.test', icon: { type: 'auto', value: '' } },
      { id: 'q3', title: 'C', url: 'https://c.test', icon: { type: 'auto', value: '' } },
    ];
    const reordered = computeQuickLinkReorder(
      qls,
      makeQuickLinkDndId('q1'),
      makeQuickLinkDndId('q3'),
    );
    expect(reordered?.map((q) => q.id)).toEqual(['q2', 'q3', 'q1']);
    expect(
      computeQuickLinkReorder(qls, makeQuickLinkDndId('q1'), makeQuickLinkDndId('q1')),
    ).toBeNull();
  });
});
