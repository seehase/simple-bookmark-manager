import { describe, expect, it } from 'vitest';
import type { BookmarkList, QuickLink } from '@sbm/shared';
import {
  QL_DROPZONE_DND_ID,
  computeBoardReorder,
  computeItemMove,
  computeListMove,
  computeQuickLinkReorder,
  makeBoardDndId,
  makeColDndId,
  makeItemDndId,
  makeListDndId,
  makeQuickLinkDndId,
  makeTrashDndId,
  parseDndId,
  sbmCollisionDetection,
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

  it('uses type-aware collision detection: ignores items when dragging lists and prefers lists over columns', () => {
    const makeContainer = (
      id: string,
      rect: { left: number; top: number; width: number; height: number },
    ) => ({
      id,
      rect: { current: { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height } },
    });

    const rectMap = new Map([
      [makeListDndId('l1'), { left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200 }],
      [
        makeListDndId('l2'),
        { left: 220, top: 0, width: 200, height: 200, right: 420, bottom: 200 },
      ],
      [
        makeItemDndId('l2', 'i1'),
        { left: 225, top: 40, width: 190, height: 30, right: 415, bottom: 70 },
      ],
      [makeColDndId(1), { left: 220, top: 0, width: 200, height: 600, right: 420, bottom: 600 }],
      [makeColDndId(2), { left: 440, top: 0, width: 200, height: 600, right: 640, bottom: 600 }],
    ]);

    const droppableContainers = Array.from(rectMap.entries()).map(([id, r]) =>
      makeContainer(id, r),
    );

    // Dragging list l1 directly over item i1 inside list l2 -> resolves to list l2 (never item or self)
    const overListHits = sbmCollisionDetection({
      active: { id: makeListDndId('l1') },
      collisionRect: { left: 250, top: 45, width: 100, height: 40, right: 350, bottom: 85 },
      droppableRects: rectMap,
      droppableContainers,
      pointerCoordinates: { x: 260, y: 55 },
    } as never);
    expect(overListHits[0]?.id).toBe(makeListDndId('l2'));

    // Dragging list l1 into empty column 2 (even when scrolled down at y=450) -> resolves to col:2
    const emptyColHits = sbmCollisionDetection({
      active: { id: makeListDndId('l1') },
      collisionRect: { left: 460, top: 440, width: 100, height: 40, right: 560, bottom: 480 },
      droppableRects: rectMap,
      droppableContainers,
      pointerCoordinates: { x: 500, y: 450 },
    } as never);
    expect(emptyColHits[0]?.id).toBe(makeColDndId(2));

    // Dragging item i1 over list l2 -> resolves to item i1 (ignores col:1)
    const itemHits = sbmCollisionDetection({
      active: { id: makeItemDndId('l1', 'i9') },
      collisionRect: { left: 250, top: 45, width: 100, height: 20, right: 350, bottom: 65 },
      droppableRects: rectMap,
      droppableContainers,
      pointerCoordinates: { x: 260, y: 55 },
    } as never);
    expect(itemHits[0]?.id).toBe(makeItemDndId('l2', 'i1'));

    // Fallback to closestCenter when pointer is outside / in a gap (e.g. keyboard drag)
    const listFallback = sbmCollisionDetection({
      active: { id: makeListDndId('l1') },
      collisionRect: { left: 460, top: 440, width: 100, height: 40, right: 560, bottom: 480 },
      droppableRects: rectMap,
      droppableContainers,
      pointerCoordinates: null,
    } as never);
    expect(listFallback.length).toBeGreaterThan(0);

    const itemFallback = sbmCollisionDetection({
      active: { id: makeItemDndId('l1', 'i9') },
      collisionRect: { left: 250, top: 150, width: 100, height: 20, right: 350, bottom: 170 },
      droppableRects: rectMap,
      droppableContainers,
      pointerCoordinates: { x: 260, y: 155 },
    } as never);
    expect(itemFallback[0]?.id).toBe(makeListDndId('l2'));
  });

  it('reorders boards horizontally via drag-and-drop', () => {
    const boards = [
      { id: 'b1', title: 'Home', columns: [[]] },
      { id: 'b2', title: 'Work', columns: [[]] },
      { id: 'b3', title: 'Privat', columns: [[]] },
    ];
    const reordered = computeBoardReorder(boards, makeBoardDndId('b3'), makeBoardDndId('b1'));
    expect(reordered?.map((b) => b.id)).toEqual(['b3', 'b1', 'b2']);
    expect(computeBoardReorder(boards, makeBoardDndId('b1'), makeBoardDndId('b1'))).toBeNull();
    expect(computeBoardReorder(boards, 'list:l1', makeBoardDndId('b2'))).toBeNull();
    expect(computeBoardReorder(boards, makeBoardDndId('missing'), makeBoardDndId('b2'))).toBeNull();
    expect(parseDndId(makeTrashDndId('bookmark', 't1'))).toEqual({
      kind: 'trash',
      entryType: 'bookmark',
      entryId: 't1',
    });
    expect(parseDndId(makeTrashDndId('list', 't2'))).toEqual({
      kind: 'trash',
      entryType: 'list',
      entryId: 't2',
    });

    const trashBmHits = sbmCollisionDetection({
      active: { id: makeTrashDndId('bookmark', 't1') },
      collisionRect: { left: 250, top: 45, width: 100, height: 20, right: 350, bottom: 65 },
      droppableRects: new Map([
        [
          makeListDndId('l2'),
          { left: 240, top: 0, width: 200, height: 200, right: 440, bottom: 200 },
        ],
      ]),
      droppableContainers: [{ id: makeListDndId('l2'), data: { current: {} } }],
      pointerCoordinates: { x: 260, y: 55 },
    } as never);
    expect(trashBmHits[0]?.id).toBe(makeListDndId('l2'));

    const trashListHits = sbmCollisionDetection({
      active: { id: makeTrashDndId('list', 't2') },
      collisionRect: { left: 460, top: 440, width: 100, height: 40, right: 560, bottom: 480 },
      droppableRects: new Map([
        [makeColDndId(2), { left: 450, top: 0, width: 200, height: 600, right: 650, bottom: 600 }],
      ]),
      droppableContainers: [{ id: makeColDndId(2), data: { current: {} } }],
      pointerCoordinates: { x: 500, y: 450 },
    } as never);
    expect(trashListHits[0]?.id).toBe(makeColDndId(2));

    // Dragging a bookmark onto the Quick Links dropzone resolves to ql-dropzone
    const pinQlHits = sbmCollisionDetection({
      active: { id: makeItemDndId('l1', 'i1') },
      collisionRect: { left: 10, top: 10, width: 100, height: 20, right: 110, bottom: 30 },
      droppableRects: new Map([
        [QL_DROPZONE_DND_ID, { left: 0, top: 0, width: 800, height: 40, right: 800, bottom: 40 }],
      ]),
      droppableContainers: [{ id: QL_DROPZONE_DND_ID, data: { current: {} } }],
      pointerCoordinates: { x: 50, y: 20 },
    } as never);
    expect(pinQlHits[0]?.id).toBe(QL_DROPZONE_DND_ID);

    // Dragging a list onto a Board Tab resolves to board:<id>
    const listToBoardHits = sbmCollisionDetection({
      active: { id: makeListDndId('l1') },
      collisionRect: { left: 100, top: 10, width: 80, height: 25, right: 180, bottom: 35 },
      droppableRects: new Map([
        [
          makeBoardDndId('b2'),
          { left: 90, top: 5, width: 100, height: 30, right: 190, bottom: 35 },
        ],
      ]),
      droppableContainers: [{ id: makeBoardDndId('b2'), data: { current: {} } }],
      pointerCoordinates: { x: 120, y: 20 },
    } as never);
    expect(listToBoardHits[0]?.id).toBe(makeBoardDndId('b2'));
  });
});
