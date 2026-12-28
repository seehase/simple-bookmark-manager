import crypto from 'node:crypto';
import {
  type Board,
  type BookmarkList,
  boardSchema,
  bookmarkItemSchema,
  fontSizeOptionSchema,
  iconConfigSchema,
  LIST_COLOR_REGEX,
  localeSchema,
  newBookmarkPositionSchema,
  quickLinkSchema,
  searchEngineSchema,
  sortModeSchema,
  UUID_REGEX,
  uuidSchema,
} from '@sbm/shared';
import { type Response, Router } from 'express';
import { z } from 'zod';
import type { AuthService } from '../auth/authService.js';
import { type AuthenticatedRequest, createRequireAuth, getAuthUser } from '../auth/middleware.js';
import type { AppConfig } from '../config.js';
import type { UserStorageService } from '../storage/userStorage.js';

const patchConfigSchema = z.object({
  theme: z.enum(['light', 'dark', 'system']).optional(),
  columnCount: z.number().int().min(1).max(6).optional(),
  openLinksInNewTab: z.boolean().optional(),
  showListBorders: z.boolean().optional(),
  listTitleSize: fontSizeOptionSchema.optional(),
  bookmarkTitleSize: fontSizeOptionSchema.optional(),
  showQuickLinks: z.boolean().optional(),
  sortMode: sortModeSchema.optional(),
  newBookmarkPosition: newBookmarkPositionSchema.optional(),
  language: localeSchema.optional(),
  defaultBoardMode: z.enum(['last', 'first']).optional(),
  searchEngine: searchEngineSchema.optional(),
  quickLinks: z.array(quickLinkSchema).max(24).optional(),
  activeBoardId: uuidSchema.optional(),
  boards: z.array(boardSchema).min(1).max(30).optional(),
});

const createBoardSchema = z.object({
  title: z.string().trim().min(1, 'Board title is required').max(60),
});

const patchBoardSchema = z.object({
  title: z.string().trim().min(1).max(60).optional(),
  columns: z.array(z.array(uuidSchema)).min(1).max(6).optional(),
});

const createListSchema = z.object({
  boardId: uuidSchema.optional(),
  columnIndex: z.number().int().min(0).max(5).default(0),
  title: z.string().trim().min(1, 'List title is required').max(80),
  color: z.string().regex(LIST_COLOR_REGEX).default('#3b82f6'),
  icon: iconConfigSchema.default({ type: 'auto', value: '' }),
  items: z.array(bookmarkItemSchema).max(500).default([]),
});

const patchListSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  color: z.string().regex(LIST_COLOR_REGEX).optional(),
  icon: iconConfigSchema.optional(),
  collapsed: z.boolean().optional(),
  items: z.array(bookmarkItemSchema).max(500).optional(),
});

const moveItemSchema = z.object({
  sourceListId: uuidSchema,
  targetListId: uuidSchema,
  itemId: uuidSchema,
  targetIndex: z.number().int().min(0).max(500),
});

const transferListSchema = z.object({
  targetBoardId: uuidSchema,
  mode: z.enum(['move', 'copy']),
  targetColumnIndex: z.number().int().min(0).max(5).default(0),
});

const restoreTrashSchema = z
  .object({
    targetBoardId: uuidSchema.optional(),
    targetColumnIndex: z.number().int().min(0).max(5).optional(),
    targetListId: uuidSchema.optional(),
    targetIndex: z.number().int().min(0).max(500).optional(),
  })
  .optional();

function resizeColumns(columns: string[][], targetCount: number): string[][] {
  const next: string[][] = Array.from({ length: targetCount }, (_, i) => [...(columns[i] ?? [])]);
  for (let i = targetCount; i < columns.length; i += 1) {
    next[targetCount - 1].push(...columns[i]);
  }
  return next;
}

export function createWorkspaceRouter(
  storage: UserStorageService,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const requireAuth = createRequireAuth(authService, config);

  router.use(requireAuth);

  // GET /api/workspace — full config + lists with ETag / 304 support
  router.get('/workspace', async (req: AuthenticatedRequest, res: Response) => {
    const userId = getAuthUser(req).id;
    let result = await storage.readWorkspace(userId);
    if (!result) {
      await storage.withLock(`user:${userId}`, () => storage.seedStarterWorkspace(userId));
      result = await storage.readWorkspace(userId);
    }
    if (!result) {
      res.status(500).json({ error: 'Unable to load workspace' });
      return;
    }

    const ifNoneMatch = req.get('If-None-Match');
    res.setHeader('ETag', result.etag);
    if (ifNoneMatch && ifNoneMatch === result.etag) {
      res.status(304).end();
      return;
    }

    res.json(result.workspace);
  });

  // PATCH /api/config — update theme, columnCount, quickLinks, searchEngine, activeBoardId, boards
  router.patch('/config', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = patchConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid config payload' });
      return;
    }

    const userId = getAuthUser(req).id;
    const updated = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;

      let boards = parsed.data.boards ?? current.boards;
      const columnCount = parsed.data.columnCount ?? current.columnCount;

      if (
        parsed.data.columnCount !== undefined &&
        parsed.data.columnCount !== current.columnCount
      ) {
        boards = boards.map((b) => ({
          ...b,
          columns: resizeColumns(b.columns, columnCount),
        }));
      }

      const activeBoardId = parsed.data.activeBoardId ?? current.activeBoardId;
      const resolvedActiveBoard = boards.some((b) => b.id === activeBoardId)
        ? activeBoardId
        : boards[0].id;

      return storage.writeUserConfig(userId, {
        ...current,
        ...parsed.data,
        columnCount,
        boards,
        activeBoardId: resolvedActiveBoard,
      });
    });

    if (!updated) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    res.json({ config: updated });
  });

  // POST /api/boards — create a new board
  router.post('/boards', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createBoardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid board payload' });
      return;
    }

    const userId = getAuthUser(req).id;
    const result = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;
      if (current.boards.length >= config.maxBoardsPerUser) {
        return {
          error: `Maximum number of boards reached (${config.maxBoardsPerUser})`,
          status: 400 as const,
        };
      }

      const newBoard: Board = {
        id: crypto.randomUUID(),
        title: parsed.data.title,
        columns: Array.from({ length: current.columnCount }, () => []),
      };
      const updated = await storage.writeUserConfig(userId, {
        ...current,
        activeBoardId: newBoard.id,
        boards: [...current.boards, newBoard],
      });
      return { board: newBoard, config: updated };
    });

    if (!result) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    if ('error' in result && result.status) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  // PATCH /api/boards/:boardId — rename board or update columns layout
  router.patch('/boards/:boardId', async (req: AuthenticatedRequest, res: Response) => {
    const boardId = String(req.params.boardId ?? '');
    if (!UUID_REGEX.test(boardId)) {
      res.status(400).json({ error: 'Invalid board ID' });
      return;
    }
    const parsed = patchBoardSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid board update' });
      return;
    }

    const userId = getAuthUser(req).id;
    const result = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;

      const idx = current.boards.findIndex((b) => b.id === boardId);
      if (idx === -1) return { error: 'Board not found', status: 404 as const };

      const updatedBoard: Board = {
        ...current.boards[idx],
        title: parsed.data.title ?? current.boards[idx].title,
        columns: parsed.data.columns ?? current.boards[idx].columns,
      };
      const boards = [...current.boards];
      boards[idx] = updatedBoard;

      const updatedConfig = await storage.writeUserConfig(userId, { ...current, boards });
      return { board: updatedBoard, config: updatedConfig };
    });

    if (!result) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    if ('error' in result && result.status) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // DELETE /api/boards/:boardId — delete a board and its orphaned lists
  router.delete('/boards/:boardId', async (req: AuthenticatedRequest, res: Response) => {
    const boardId = String(req.params.boardId ?? '');
    if (!UUID_REGEX.test(boardId)) {
      res.status(400).json({ error: 'Invalid board ID' });
      return;
    }

    const userId = getAuthUser(req).id;
    const result = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;
      if (current.boards.length <= 1) {
        return { error: 'Cannot delete the last remaining board', status: 400 as const };
      }

      const target = current.boards.find((b) => b.id === boardId);
      if (!target) return { error: 'Board not found', status: 404 as const };

      const remainingBoards = current.boards.filter((b) => b.id !== boardId);
      const stillReferenced = new Set(remainingBoards.flatMap((b) => b.columns.flat()));
      const archivedLists: BookmarkList[] = [];
      for (const listId of target.columns.flat()) {
        if (!stillReferenced.has(listId)) {
          const existingList = await storage.readList(userId, listId);
          if (existingList) archivedLists.push(existingList);
          await storage.deleteList(userId, listId);
        }
      }

      await storage.addTrashEntry(userId, {
        id: crypto.randomUUID(),
        type: 'board',
        deletedAt: new Date().toISOString(),
        board: target,
        lists: archivedLists,
      });

      const activeBoardId =
        current.activeBoardId === boardId ? remainingBoards[0].id : current.activeBoardId;
      const updatedConfig = await storage.writeUserConfig(userId, {
        ...current,
        activeBoardId,
        boards: remainingBoards,
      });
      return { config: updatedConfig };
    });

    if (!result) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    if ('error' in result && result.status) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // POST /api/lists — create a new list and place it in a board column
  router.post('/lists', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createListSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid list payload' });
      return;
    }

    const userId = getAuthUser(req).id;
    const result = await storage.withLock(`user:${userId}`, async () => {
      const current = await storage.readUserConfig(userId);
      if (!current) return null;

      const allLists = await storage.readAllLists(userId);
      const existingListCount = Object.keys(allLists).length;
      if (existingListCount >= config.maxListsPerUser) {
        return {
          error: `Maximum number of lists reached (${config.maxListsPerUser})`,
          status: 400 as const,
        };
      }
      const existingBookmarkCount = Object.values(allLists).reduce(
        (sum, l) => sum + l.items.length,
        0,
      );
      if (existingBookmarkCount + parsed.data.items.length > config.maxBookmarksPerUser) {
        return {
          error: `Maximum number of bookmarks reached (${config.maxBookmarksPerUser})`,
          status: 400 as const,
        };
      }

      const targetBoardId = parsed.data.boardId ?? current.activeBoardId;
      const boardIdx = current.boards.findIndex((b) => b.id === targetBoardId);
      if (boardIdx === -1) return { error: 'Board not found', status: 404 as const };

      const newList: BookmarkList = {
        id: crypto.randomUUID(),
        title: parsed.data.title,
        color: parsed.data.color,
        icon: parsed.data.icon,
        collapsed: false,
        items: parsed.data.items,
      };
      await storage.writeList(userId, newList);

      const board = current.boards[boardIdx];
      const colIdx = Math.min(parsed.data.columnIndex, board.columns.length - 1);
      const nextColumns = board.columns.map((col, idx) =>
        idx === colIdx ? [...col, newList.id] : [...col],
      );
      const nextBoards = [...current.boards];
      nextBoards[boardIdx] = { ...board, columns: nextColumns };

      const updatedConfig = await storage.writeUserConfig(userId, {
        ...current,
        boards: nextBoards,
      });
      return { list: newList, config: updatedConfig };
    });

    if (!result) {
      res.status(404).json({ error: 'Workspace not found' });
      return;
    }
    if ('error' in result && result.status) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  // POST /api/lists/move-item — atomic cross-list bookmark move
  router.post('/lists/move-item', async (req: AuthenticatedRequest, res: Response) => {
    const parsed = moveItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid move payload' });
      return;
    }

    const { sourceListId, targetListId, itemId, targetIndex } = parsed.data;
    const userId = getAuthUser(req).id;

    const result = await storage.withLock(`user:${userId}`, async () => {
      const source = await storage.readList(userId, sourceListId);
      if (!source) return { error: 'Source list not found', status: 404 as const };

      const itemIdx = source.items.findIndex((item) => item.id === itemId);
      if (itemIdx === -1) return { error: 'Bookmark item not found', status: 404 as const };

      const [movedItem] = source.items.splice(itemIdx, 1);

      if (sourceListId === targetListId) {
        const clamped = Math.max(0, Math.min(targetIndex, source.items.length));
        source.items.splice(clamped, 0, movedItem);
        const saved = await storage.writeList(userId, source);
        return { sourceList: saved, targetList: saved };
      }

      const target = await storage.readList(userId, targetListId);
      if (!target) return { error: 'Target list not found', status: 404 as const };

      const clamped = Math.max(0, Math.min(targetIndex, target.items.length));
      target.items.splice(clamped, 0, movedItem);

      const [savedSource, savedTarget] = await Promise.all([
        storage.writeList(userId, source),
        storage.writeList(userId, target),
      ]);
      return { sourceList: savedSource, targetList: savedTarget };
    });

    if ('error' in result && result.status) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // POST /api/lists/:listId/transfer — move or copy a list to another board tab
  router.post('/lists/:listId/transfer', async (req: AuthenticatedRequest, res: Response) => {
    const listId = String(req.params.listId ?? '');
    if (!UUID_REGEX.test(listId)) {
      res.status(400).json({ error: 'Invalid list ID' });
      return;
    }
    const parsed = transferListSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transfer data' });
      return;
    }

    const userId = getAuthUser(req).id;
    const { targetBoardId, mode, targetColumnIndex } = parsed.data;

    const result = await storage.withLock(`user:${userId}`, async () => {
      const [existing, currentConfig] = await Promise.all([
        storage.readList(userId, listId),
        storage.readUserConfig(userId),
      ]);
      if (!existing) return { error: 'List not found', status: 404 as const };
      if (!currentConfig) return { error: 'Config not found', status: 404 as const };

      const targetBoardExists = currentConfig.boards.some((b) => b.id === targetBoardId);
      if (!targetBoardExists) return { error: 'Target board not found', status: 404 as const };

      if (mode === 'move') {
        const boards = currentConfig.boards.map((b) => {
          const cleanedCols = b.columns.map((col) => col.filter((id) => id !== listId));
          if (b.id !== targetBoardId) {
            return { ...b, columns: cleanedCols };
          }
          const colIdx = Math.min(targetColumnIndex, Math.max(0, cleanedCols.length - 1));
          const nextCols = cleanedCols.map((col, idx) => (idx === colIdx ? [...col, listId] : col));
          return { ...b, columns: nextCols };
        });
        const updatedConfig = await storage.writeUserConfig(userId, { ...currentConfig, boards });
        return { list: existing, config: updatedConfig, status: 200 as const };
      }

      // mode === 'copy': create a fresh list UUID + fresh item UUIDs
      const allLists = await storage.readAllLists(userId);
      if (Object.keys(allLists).length >= config.maxListsPerUser) {
        return {
          error: `Maximum number of lists reached (${config.maxListsPerUser})`,
          status: 400 as const,
        };
      }
      const totalBookmarks = Object.values(allLists).reduce((sum, l) => sum + l.items.length, 0);
      if (totalBookmarks + existing.items.length > config.maxBookmarksPerUser) {
        return {
          error: `Maximum number of bookmarks reached (${config.maxBookmarksPerUser})`,
          status: 400 as const,
        };
      }
      const copiedList: BookmarkList = {
        ...existing,
        id: crypto.randomUUID(),
        icon: { ...existing.icon },
        items: existing.items.map((item) => ({
          ...item,
          id: crypto.randomUUID(),
          icon: { ...item.icon },
        })),
      };
      const savedCopy = await storage.writeList(userId, copiedList);
      const boards = currentConfig.boards.map((b) => {
        if (b.id !== targetBoardId) return b;
        const colIdx = Math.min(targetColumnIndex, Math.max(0, b.columns.length - 1));
        const nextCols = b.columns.map((col, idx) =>
          idx === colIdx ? [...col, savedCopy.id] : col,
        );
        return { ...b, columns: nextCols };
      });
      const updatedConfig = await storage.writeUserConfig(userId, { ...currentConfig, boards });
      return { list: savedCopy, config: updatedConfig, status: 201 as const };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ list: result.list, config: result.config });
  });

  // PATCH /api/lists/:listId — update list title, color, icon, collapsed, or items
  router.patch('/lists/:listId', async (req: AuthenticatedRequest, res: Response) => {
    const listId = String(req.params.listId ?? '');
    if (!UUID_REGEX.test(listId)) {
      res.status(400).json({ error: 'Invalid list ID' });
      return;
    }
    const parsed = patchListSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid list update' });
      return;
    }

    const userId = getAuthUser(req).id;
    const result = await storage.withLock(`user:${userId}`, async () => {
      const existing = await storage.readList(userId, listId);
      if (!existing) return null;

      if (parsed.data.items && parsed.data.items.length > existing.items.length) {
        const allLists = await storage.readAllLists(userId);
        const otherBookmarks = Object.values(allLists).reduce(
          (sum, l) => (l.id === listId ? sum : sum + l.items.length),
          0,
        );
        if (otherBookmarks + parsed.data.items.length > config.maxBookmarksPerUser) {
          return {
            error: `Maximum number of bookmarks reached (${config.maxBookmarksPerUser})`,
            status: 400 as const,
          };
        }
      }

      const saved = await storage.writeList(userId, {
        ...existing,
        ...parsed.data,
      });
      return { list: saved };
    });

    if (!result) {
      res.status(404).json({ error: 'List not found' });
      return;
    }
    if ('error' in result && result.status) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  // DELETE /api/lists/:listId — archive list to Trash and remove from board columns
  router.delete('/lists/:listId', async (req: AuthenticatedRequest, res: Response) => {
    const listId = String(req.params.listId ?? '');
    if (!UUID_REGEX.test(listId)) {
      res.status(400).json({ error: 'Invalid list ID' });
      return;
    }

    const userId = getAuthUser(req).id;
    const result = await storage.withLock(`user:${userId}`, async () => {
      const existingList = await storage.readList(userId, listId);
      const deleted = await storage.deleteList(userId, listId);
      if (!deleted) return null;

      const current = await storage.readUserConfig(userId);
      if (!current) return { config: null };

      let sourceBoardId = current.activeBoardId;
      let sourceBoardTitle = current.boards[0]?.title ?? 'Board';
      let columnIndex = 0;
      for (const b of current.boards) {
        const colIdx = b.columns.findIndex((col) => col.includes(listId));
        if (colIdx !== -1) {
          sourceBoardId = b.id;
          sourceBoardTitle = b.title;
          columnIndex = colIdx;
          break;
        }
      }

      if (existingList) {
        await storage.addTrashEntry(userId, {
          id: crypto.randomUUID(),
          type: 'list',
          deletedAt: new Date().toISOString(),
          sourceBoardId,
          sourceBoardTitle,
          columnIndex,
          list: existingList,
        });
      }

      const boards = current.boards.map((b) => ({
        ...b,
        columns: b.columns.map((col) => col.filter((id) => id !== listId)),
      }));
      const updatedConfig = await storage.writeUserConfig(userId, { ...current, boards });
      return { config: updatedConfig };
    });

    if (!result) {
      res.status(404).json({ error: 'List not found' });
      return;
    }
    res.json(result);
  });

  // DELETE /api/lists/:listId/items/:itemId — remove a bookmark and archive it to Trash
  router.delete(
    '/lists/:listId/items/:itemId',
    async (req: AuthenticatedRequest, res: Response) => {
      const listId = String(req.params.listId ?? '');
      const itemId = String(req.params.itemId ?? '');
      if (!UUID_REGEX.test(listId) || !UUID_REGEX.test(itemId)) {
        res.status(400).json({ error: 'Invalid list or bookmark ID' });
        return;
      }

      const userId = getAuthUser(req).id;
      const result = await storage.withLock(`user:${userId}`, async () => {
        const existingList = await storage.readList(userId, listId);
        if (!existingList) return null;

        const idx = existingList.items.findIndex((it) => it.id === itemId);
        if (idx === -1) return null;

        const [removedItem] = existingList.items.splice(idx, 1);
        const updatedList = await storage.writeList(userId, existingList);
        await storage.addTrashEntry(userId, {
          id: crypto.randomUUID(),
          type: 'bookmark',
          deletedAt: new Date().toISOString(),
          sourceListId: existingList.id,
          sourceListTitle: existingList.title,
          item: removedItem,
        });
        return { list: updatedList };
      });

      if (!result) {
        res.status(404).json({ error: 'Bookmark not found' });
        return;
      }
      res.json(result);
    },
  );

  // GET /api/trash — list all soft-deleted bookmarks, lists, and boards for the current user
  router.get('/trash', async (req: AuthenticatedRequest, res: Response) => {
    const items = await storage.readTrash(getAuthUser(req).id);
    res.json({ items });
  });

  // POST /api/trash/:entryId/restore — restore a board, list, or bookmark from Trash (supports DnD targets)
  router.post('/trash/:entryId/restore', async (req: AuthenticatedRequest, res: Response) => {
    const entryId = String(req.params.entryId ?? '');
    if (!UUID_REGEX.test(entryId)) {
      res.status(400).json({ error: 'Invalid trash entry ID' });
      return;
    }
    const parsedTarget = restoreTrashSchema.safeParse(req.body);
    if (!parsedTarget.success) {
      res.status(400).json({ error: 'Invalid restore target' });
      return;
    }
    const target = parsedTarget.data ?? {};

    const userId = getAuthUser(req).id;
    const restored = await storage.withLock(`user:${userId}`, async () => {
      const trash = await storage.readTrash(userId);
      const idx = trash.findIndex((e) => e.id === entryId);
      if (idx === -1) return null;

      const entry = trash[idx];
      const [current, allLists] = await Promise.all([
        storage.readUserConfig(userId),
        storage.readAllLists(userId),
      ]);
      if (!current) return null;

      const existingListCount = Object.keys(allLists).length;
      const existingBookmarkCount = Object.values(allLists).reduce(
        (sum, l) => sum + l.items.length,
        0,
      );

      if (entry.type === 'board') {
        if (current.boards.length >= config.maxBoardsPerUser) {
          return {
            error: `Maximum number of boards reached (${config.maxBoardsPerUser})`,
            status: 400 as const,
          };
        }
        if (existingListCount + entry.lists.length > config.maxListsPerUser) {
          return {
            error: `Maximum number of lists reached (${config.maxListsPerUser})`,
            status: 400 as const,
          };
        }
        const restoreBookmarks = entry.lists.reduce((sum, l) => sum + l.items.length, 0);
        if (existingBookmarkCount + restoreBookmarks > config.maxBookmarksPerUser) {
          return {
            error: `Maximum number of bookmarks reached (${config.maxBookmarksPerUser})`,
            status: 400 as const,
          };
        }
        const boardExists = current.boards.some((b) => b.id === entry.board.id);
        const restoredBoard: Board = boardExists
          ? { ...entry.board, id: crypto.randomUUID() }
          : entry.board;
        for (const list of entry.lists) {
          await storage.writeList(userId, list);
        }
        await storage.writeUserConfig(userId, {
          ...current,
          activeBoardId: restoredBoard.id,
          boards: [...current.boards, restoredBoard],
        });
      } else if (entry.type === 'list') {
        if (existingListCount >= config.maxListsPerUser) {
          return {
            error: `Maximum number of lists reached (${config.maxListsPerUser})`,
            status: 400 as const,
          };
        }
        if (existingBookmarkCount + entry.list.items.length > config.maxBookmarksPerUser) {
          return {
            error: `Maximum number of bookmarks reached (${config.maxBookmarksPerUser})`,
            status: 400 as const,
          };
        }
        const listExists = Boolean(await storage.readList(userId, entry.list.id));
        const restoredList: BookmarkList = listExists
          ? { ...entry.list, id: crypto.randomUUID() }
          : entry.list;
        await storage.writeList(userId, restoredList);

        const desiredBoardId = target.targetBoardId ?? entry.sourceBoardId;
        const targetBoardId = current.boards.some((b) => b.id === desiredBoardId)
          ? desiredBoardId
          : current.activeBoardId;
        const desiredCol = target.targetColumnIndex ?? entry.columnIndex;
        const boards = current.boards.map((b) => {
          if (b.id !== targetBoardId) return b;
          const colIdx = Math.min(desiredCol, Math.max(0, b.columns.length - 1));
          const cols = b.columns.map((c, i) => (i === colIdx ? [...c, restoredList.id] : c));
          return { ...b, columns: cols };
        });
        await storage.writeUserConfig(userId, { ...current, boards });
      } else {
        // entry.type === 'bookmark'
        if (existingBookmarkCount >= config.maxBookmarksPerUser) {
          return {
            error: `Maximum number of bookmarks reached (${config.maxBookmarksPerUser})`,
            status: 400 as const,
          };
        }
        const candidateListIds = [
          target.targetListId,
          entry.sourceListId,
          current.boards.find((b) => b.id === current.activeBoardId)?.columns.flat()[0],
          current.boards.flatMap((b) => b.columns.flat())[0],
        ].filter((id): id is string => Boolean(id));

        let destList: BookmarkList | null = null;
        for (const cid of candidateListIds) {
          destList = await storage.readList(userId, cid);
          if (destList) break;
        }
        if (!destList) {
          // If no list exists at all, create a "Restored" list on the active board
          const newList: BookmarkList = {
            id: crypto.randomUUID(),
            title: entry.sourceListTitle || 'Restored',
            color: '#3b82f6',
            icon: { type: 'auto', value: '' },
            collapsed: false,
            items: [entry.item],
          };
          await storage.writeList(userId, newList);
          const boards = current.boards.map((b) =>
            b.id === current.activeBoardId
              ? { ...b, columns: b.columns.map((c, i) => (i === 0 ? [...c, newList.id] : c)) }
              : b,
          );
          await storage.writeUserConfig(userId, { ...current, boards });
        } else {
          const itemExists = destList.items.some((it) => it.id === entry.item.id);
          const restoredItem = itemExists ? { ...entry.item, id: crypto.randomUUID() } : entry.item;
          const nextItems = [...destList.items];
          const insertIdx =
            target.targetIndex !== undefined
              ? Math.max(0, Math.min(target.targetIndex, nextItems.length))
              : nextItems.length;
          nextItems.splice(insertIdx, 0, restoredItem);
          await storage.writeList(userId, { ...destList, items: nextItems });
        }
      }

      trash.splice(idx, 1);
      await storage.writeTrash(userId, trash);
      return storage.readWorkspace(userId);
    });

    if (!restored) {
      res.status(404).json({ error: 'Trash item not found' });
      return;
    }
    if ('error' in restored) {
      res.status(restored.status).json({ error: restored.error });
      return;
    }
    res.json({ workspace: restored.workspace });
  });

  // DELETE /api/trash/:entryId — permanently delete a single trash entry
  router.delete('/trash/:entryId', async (req: AuthenticatedRequest, res: Response) => {
    const entryId = String(req.params.entryId ?? '');
    if (!UUID_REGEX.test(entryId)) {
      res.status(400).json({ error: 'Invalid trash entry ID' });
      return;
    }

    const userId = getAuthUser(req).id;
    const deleted = await storage.withLock(`user:${userId}`, async () => {
      const trash = await storage.readTrash(userId);
      const next = trash.filter((e) => e.id !== entryId);
      if (next.length === trash.length) return false;
      await storage.writeTrash(userId, next);
      return true;
    });

    if (!deleted) {
      res.status(404).json({ error: 'Trash item not found' });
      return;
    }
    res.json({ ok: true });
  });

  // DELETE /api/trash — empty Trash for current user
  router.delete('/trash', async (req: AuthenticatedRequest, res: Response) => {
    const userId = getAuthUser(req).id;
    await storage.withLock(`user:${userId}`, () => storage.writeTrash(userId, []));
    res.json({ ok: true });
  });

  return router;
}
