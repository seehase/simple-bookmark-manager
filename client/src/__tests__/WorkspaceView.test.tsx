// @vitest-environment jsdom

import type { UserPublic, WorkspacePayload } from '@sbm/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCsrfToken } from '../api/client';
import { WorkspaceView } from '../components/WorkspaceView';

const USER: UserPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'alice',
  role: 'admin',
  createdAt: new Date().toISOString(),
};

function makeWorkspace(): WorkspacePayload {
  const boardId = '00000000-0000-4000-8000-000000000010';
  const list1Id = '00000000-0000-4000-8000-000000000020';
  const list2Id = '00000000-0000-4000-8000-000000000021';
  return {
    config: {
      schemaVersion: 1,
      theme: 'light',
      columnCount: 4,
      openLinksInNewTab: true,
      showListBorders: true,
      listTitleSize: 'md',
      bookmarkTitleSize: 'md',
      showQuickLinks: true,
      sortMode: 'manual',
      newBookmarkPosition: 'top',
      language: 'en',
      defaultBoardMode: 'last',
      searchEngine: { name: 'DuckDuckGo', urlTemplate: 'https://duckduckgo.com/?q=%s' },
      quickLinks: [
        {
          id: '00000000-0000-4000-8000-000000000030',
          title: 'GitHub',
          url: 'https://github.com',
          icon: { type: 'emoji', value: '🐙' },
        },
      ],
      activeBoardId: boardId,
      boards: [{ id: boardId, title: 'Home', columns: [[list1Id], [list2Id], [], []] }],
    },
    lists: {
      [list1Id]: {
        id: list1Id,
        title: 'Dev',
        color: '#3b82f6',
        icon: { type: 'lucide', value: 'code-2' },
        collapsed: false,
        items: [
          {
            id: '00000000-0000-4000-8000-000000000040',
            title: 'MDN',
            url: 'https://developer.mozilla.org',
            icon: { type: 'auto', value: '' },
          },
          {
            id: '00000000-0000-4000-8000-000000000042',
            title: 'NAS',
            url: 'http://192.168.0.10',
            icon: { type: 'auto', value: '' },
          },
        ],
      },
      [list2Id]: {
        id: list2Id,
        title: 'News',
        color: '#10b981',
        icon: { type: 'auto', value: '' },
        collapsed: false,
        items: [
          {
            id: '00000000-0000-4000-8000-000000000041',
            title: 'Hacker News',
            url: 'https://news.ycombinator.com',
            icon: { type: 'auto', value: '' },
          },
        ],
      },
    },
  };
}

function mockWorkspaceFetch(ws: WorkspacePayload) {
  let seq = 100;
  const trashItems: Array<Record<string, unknown>> = [];
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url === '/api/workspace') {
      const inm = (init?.headers as Record<string, string> | undefined)?.['If-None-Match'];
      if (inm === '"e1"') {
        return new Response(null, { status: 304, headers: { ETag: '"e1"' } });
      }
      return new Response(JSON.stringify(ws), { status: 200, headers: { ETag: '"e1"' } });
    }
    if (url === '/api/auth/csrf') {
      return new Response(JSON.stringify({ csrfToken: 'c'.repeat(64) }), { status: 200 });
    }
    if (url === '/api/auth/invites' && method === 'GET') {
      return new Response(
        JSON.stringify({
          invites: [
            {
              id: '00000000-0000-4000-8000-000000000551',
              codePreview: 'used01...1111',
              createdBy: 'alice',
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 86400000).toISOString(),
              status: 'used',
              usedBy: 'bob',
            },
            {
              id: '00000000-0000-4000-8000-000000000552',
              codePreview: 'exp002...2222',
              createdBy: 'alice',
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() - 86400000).toISOString(),
              status: 'expired',
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url === '/api/auth/invites' && method === 'POST') {
      return new Response(
        JSON.stringify({
          inviteCode: 'new-invite-code-12345678',
          invite: {
            id: '00000000-0000-4000-8000-000000000555',
            codePreview: 'new-in...5678',
            createdBy: 'alice',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            status: 'active',
          },
        }),
        { status: 201 },
      );
    }
    if (url.startsWith('/api/auth/invites/') && method === 'DELETE') {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url === '/api/favicon/refresh' && method === 'POST') {
      return new Response(JSON.stringify({ cleared: 2, cacheVersion: 12345 }), { status: 200 });
    }
    if (url === '/api/tools/check-links' && method === 'POST') {
      return new Response(
        JSON.stringify({
          brokenUrls: ['https://news.ycombinator.com'],
          checkedCount: 2,
          skippedCount: 1,
        }),
        { status: 200 },
      );
    }
    if (url === '/api/config' && method === 'PATCH') {
      const patch = JSON.parse(String(init?.body));
      ws.config = { ...ws.config, ...patch };
      return new Response(JSON.stringify({ config: ws.config }), { status: 200 });
    }
    if (url === '/api/boards' && method === 'POST') {
      const body = JSON.parse(String(init?.body));
      const newBoard = {
        id: `00000000-0000-4000-8000-000000000${seq++}`,
        title: body.title,
        columns: [[], [], [], []],
      };
      ws.config.boards.push(newBoard);
      ws.config.activeBoardId = newBoard.id;
      return new Response(JSON.stringify({ board: newBoard, config: ws.config }), { status: 201 });
    }
    if (url.startsWith('/api/boards/') && method === 'PATCH') {
      const boardId = url.split('/').pop() ?? '';
      const body = JSON.parse(String(init?.body));
      ws.config.boards = ws.config.boards.map((b) => (b.id === boardId ? { ...b, ...body } : b));
      const board = ws.config.boards.find((b) => b.id === boardId);
      return new Response(JSON.stringify({ board, config: ws.config }), { status: 200 });
    }
    if (url === '/api/trash' && method === 'GET') {
      return new Response(JSON.stringify({ items: trashItems }), { status: 200 });
    }
    if (url.startsWith('/api/trash/') && url.endsWith('/restore') && method === 'POST') {
      const entryId = url.split('/')[3] ?? '';
      const idx = trashItems.findIndex((e) => e.id === entryId);
      if (idx !== -1) {
        const entry = trashItems.splice(idx, 1)[0] as {
          type: string;
          board?: { id: string; title: string; columns: string[][] };
        };
        if (entry.type === 'board' && entry.board) {
          ws.config.boards.push(entry.board);
          ws.config.activeBoardId = entry.board.id;
        }
      }
      return new Response(JSON.stringify({ workspace: ws }), { status: 200 });
    }
    if (url.startsWith('/api/trash/') && method === 'DELETE') {
      const entryId = url.split('/').pop() ?? '';
      const idx = trashItems.findIndex((e) => e.id === entryId);
      if (idx !== -1) trashItems.splice(idx, 1);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url === '/api/trash' && method === 'DELETE') {
      trashItems.length = 0;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (url.startsWith('/api/boards/') && method === 'DELETE') {
      const boardId = url.split('/').pop() ?? '';
      const removed = ws.config.boards.find((b) => b.id === boardId);
      if (removed) {
        trashItems.unshift({
          id: `00000000-0000-4000-8000-000000000${seq++}`,
          type: 'board',
          deletedAt: new Date().toISOString(),
          board: removed,
          lists: [],
        });
      }
      ws.config.boards = ws.config.boards.filter((b) => b.id !== boardId);
      ws.config.activeBoardId = ws.config.boards[0].id;
      return new Response(JSON.stringify({ config: ws.config }), { status: 200 });
    }
    if (url === '/api/lists' && method === 'POST') {
      const body = JSON.parse(String(init?.body));
      const newList = {
        id: `00000000-0000-4000-8000-000000000${seq++}`,
        title: body.title,
        color: body.color ?? '#3b82f6',
        icon: body.icon ?? { type: 'auto', value: '' },
        collapsed: false,
        items: body.items ?? [],
      };
      ws.lists[newList.id] = newList;
      ws.config.boards[0].columns[0].push(newList.id);
      return new Response(JSON.stringify({ list: newList, config: ws.config }), { status: 201 });
    }
    if (url.startsWith('/api/lists/') && url.endsWith('/transfer') && method === 'POST') {
      const listId = url.split('/')[3] ?? '';
      const body = JSON.parse(String(init?.body)) as {
        targetBoardId: string;
        mode: 'move' | 'copy';
        targetColumnIndex?: number;
      };
      const existing = ws.lists[listId];
      const colIdx = body.targetColumnIndex ?? 0;
      if (body.mode === 'move') {
        ws.config.boards = ws.config.boards.map((b) => {
          const cleaned = b.columns.map((c) => c.filter((id) => id !== listId));
          if (b.id !== body.targetBoardId) return { ...b, columns: cleaned };
          cleaned[colIdx] = [...(cleaned[colIdx] ?? []), listId];
          return { ...b, columns: cleaned };
        });
        return new Response(JSON.stringify({ list: existing, config: ws.config }), { status: 200 });
      }
      const copied = {
        ...existing,
        id: `00000000-0000-4000-8000-000000000${seq++}`,
      };
      ws.lists[copied.id] = copied;
      ws.config.boards = ws.config.boards.map((b) => {
        if (b.id !== body.targetBoardId) return b;
        const nextCols = b.columns.map((c, idx) => (idx === colIdx ? [...c, copied.id] : c));
        return { ...b, columns: nextCols };
      });
      return new Response(JSON.stringify({ list: copied, config: ws.config }), { status: 201 });
    }
    if (url.startsWith('/api/lists/') && method === 'PATCH') {
      const listId = url.split('/').pop() ?? '';
      const patch = JSON.parse(String(init?.body));
      ws.lists[listId] = { ...ws.lists[listId], ...patch };
      return new Response(JSON.stringify({ list: ws.lists[listId] }), { status: 200 });
    }
    if (url.includes('/items/') && method === 'DELETE') {
      const parts = url.split('/');
      const listId = parts[3] ?? '';
      const itemId = parts[5] ?? '';
      const list = ws.lists[listId];
      const removed = list.items.find((it) => it.id === itemId);
      if (removed) {
        trashItems.unshift({
          id: `00000000-0000-4000-8000-000000000${seq++}`,
          type: 'bookmark',
          deletedAt: new Date().toISOString(),
          sourceListId: listId,
          sourceListTitle: list.title,
          item: removed,
        });
      }
      ws.lists[listId] = { ...list, items: list.items.filter((it) => it.id !== itemId) };
      return new Response(JSON.stringify({ list: ws.lists[listId] }), { status: 200 });
    }
    if (url.startsWith('/api/lists/') && method === 'DELETE') {
      const listId = url.split('/').pop() ?? '';
      delete ws.lists[listId];
      ws.config.boards = ws.config.boards.map((b) => ({
        ...b,
        columns: b.columns.map((c) => c.filter((id) => id !== listId)),
      }));
      return new Response(JSON.stringify({ config: ws.config }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
}

describe('WorkspaceView', () => {
  afterEach(() => {
    cleanup();
    clearCsrfToken();
    vi.restoreAllMocks();
  });

  it('supports lists, bookmarks, quick links, search, collapse, and Undo toast', async () => {
    const ws = makeWorkspace();
    mockWorkspaceFetch(ws);
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const onThemeChange = vi.fn();

    render(
      <WorkspaceView
        user={USER}
        backendVersion="0.1.0"
        onThemeChange={onThemeChange}
        onLogout={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('MDN')).toBeTruthy();
    });

    // Search filter + web search submit
    const searchInput = screen.getByLabelText(/Search bookmarks or web/i);
    fireEvent.change(searchInput, { target: { value: 'Hacker' } });
    expect(screen.queryByText('MDN')).toBeNull();
    const searchForm = searchInput.closest('form');
    if (searchForm) fireEvent.submit(searchForm);
    expect(openSpy).toHaveBeenCalledWith(
      'https://duckduckgo.com/?q=Hacker',
      '_blank',
      'noopener,noreferrer',
    );
    fireEvent.click(screen.getByLabelText(/Clear search/i));

    // Add bookmark with icon picker & invalid URL rejection
    fireEvent.click(screen.getByLabelText(/Add bookmark to Dev/i));
    fireEvent.change(screen.getByLabelText(/^URL$/i), { target: { value: 'javascript:alert(1)' } });
    const urlForm = screen.getByLabelText(/^URL$/i).closest('form');
    if (urlForm) fireEvent.submit(urlForm);
    expect(screen.getByRole('alert').textContent).toMatch(/http/i);

    fireEvent.change(screen.getByLabelText(/^URL$/i), { target: { value: 'https://react.dev' } });
    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: 'React' } });
    fireEvent.change(screen.getByLabelText(/^Tags/i), { target: { value: 'frontend, ui' } });
    fireEvent.change(screen.getByLabelText(/^Notes/i), {
      target: { value: 'Official React docs' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Emoji' }));
    fireEvent.change(screen.getByPlaceholderText(/e\.g\./i), { target: { value: '⚛️' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText('React')).toBeTruthy());

    // Edit bookmark with custom Icon URL
    fireEvent.click(screen.getByLabelText(/Edit bookmark React/i));
    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: 'React Docs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Icon URL' }));
    fireEvent.change(screen.getByLabelText(/Alternative icon URL/i), {
      target: { value: 'https://react.dev/favicon.ico' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    fireEvent.click(screen.getByRole('button', { name: 'Icon URL' }));
    fireEvent.change(screen.getByLabelText(/Alternative icon URL/i), {
      target: { value: 'https://react.dev/favicon.ico' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText('React Docs')).toBeTruthy());

    // Open all links + collapse/expand list
    fireEvent.click(screen.getByLabelText(/List actions for Dev/i));
    fireEvent.click(screen.getByLabelText(/Open all in Dev/i));
    fireEvent.click(screen.getByLabelText(/Collapse Dev/i));
    await waitFor(() => expect(screen.queryByText('MDN')).toBeNull());
    fireEvent.click(screen.getByLabelText(/Expand Dev/i));
    await waitFor(() => expect(screen.getByText('MDN')).toBeTruthy());

    // Delete & Undo bookmark
    fireEvent.click(screen.getByLabelText(/Delete bookmark MDN/i));
    await waitFor(() => expect(screen.getByText(/Deleted "MDN"/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
    await waitFor(() => expect(screen.getByText('MDN')).toBeTruthy());

    // Create, edit, delete & undo list
    fireEvent.click(screen.getByRole('button', { name: /New List/i }));
    fireEvent.change(screen.getByLabelText(/List Title/i), { target: { value: 'Homelab' } });
    fireEvent.click(screen.getByLabelText(/Color #10b981/i));
    fireEvent.click(screen.getByRole('button', { name: 'Lucide' }));
    fireEvent.change(screen.getByLabelText(/Lucide icon/i), { target: { value: 'server' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText('Homelab')).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/List actions for Homelab/i));
    fireEvent.click(screen.getByLabelText(/Edit list Homelab/i));
    fireEvent.change(screen.getByLabelText(/List Title/i), { target: { value: 'NAS & Lab' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText('NAS & Lab')).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/List actions for NAS & Lab/i));
    fireEvent.click(screen.getByLabelText(/Delete list NAS & Lab/i));
    fireEvent.click(screen.getByRole('button', { name: /Move to Trash/i }));
    await waitFor(() => expect(screen.getByText(/Deleted list "NAS & Lab"/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
    await waitFor(() => expect(screen.getByText('NAS & Lab')).toBeTruthy());
  });

  it('supports boards CRUD, quick links CRUD, settings save, and visibilitychange sync', async () => {
    const ws = makeWorkspace();
    mockWorkspaceFetch(ws);
    const onThemeChange = vi.fn();

    render(
      <WorkspaceView
        user={USER}
        backendVersion="0.1.0"
        onThemeChange={onThemeChange}
        onLogout={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getAllByText('GitHub').length).toBeGreaterThanOrEqual(1));

    // Add, edit, delete & undo Quick Link
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    fireEvent.change(screen.getByLabelText(/^URL$/i), { target: { value: 'https://google.com' } });
    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: 'Google' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText('Google')).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/Edit quick link Google/i));
    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: 'Search' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByText('Search')).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/Delete quick link Search/i));
    await waitFor(() => expect(screen.getByText(/Deleted quick link "Search"/i)).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Dismiss notification/i));

    // Add, rename, switch, and delete Board
    fireEvent.click(screen.getByLabelText(/New board/i));
    fireEvent.change(screen.getByLabelText(/Board Name/i), { target: { value: 'Work' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Work' })).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/Board actions for Work/i));
    fireEvent.click(screen.getByLabelText(/Rename board Work/i));
    fireEvent.change(screen.getByLabelText(/Board Name/i), { target: { value: 'Work Ops' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Work Ops' })).toBeTruthy());

    // Switch back to Home, copy Dev list to Work Ops, then move News list to Work Ops & undo
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    await waitFor(() => expect(screen.getByLabelText(/List actions for Dev/i)).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/List actions for Dev/i));
    fireEvent.click(screen.getByLabelText(/Move or copy list Dev/i));
    fireEvent.click(screen.getByRole('button', { name: /Copy to Board/i }));
    fireEvent.change(screen.getByLabelText(/Target Board/i), {
      target: { value: ws.config.boards[0].id },
    });
    fireEvent.click(screen.getByRole('button', { name: /Move to Board/i }));
    fireEvent.click(screen.getByRole('button', { name: /Copy to Board/i }));
    fireEvent.change(screen.getByLabelText(/Target Board/i), {
      target: { value: ws.config.boards[1].id },
    });
    fireEvent.change(screen.getByLabelText(/Target Column/i), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /^Copy List$/i }));
    await waitFor(() => expect(screen.getByText(/Copied "Dev" to "Work Ops"/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));

    fireEvent.click(screen.getByLabelText(/List actions for News/i));
    fireEvent.click(screen.getByLabelText(/Move or copy list News/i));
    fireEvent.click(screen.getByRole('button', { name: /^Move List$/i }));
    await waitFor(() => expect(screen.getByText(/Moved "News" to "Work Ops"/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
    await waitFor(() => expect(screen.getByText('News')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Work Ops' }));
    await waitFor(() => expect(screen.getByLabelText(/Board actions for Work Ops/i)).toBeTruthy());

    // Cross-board search from Work Ops finds bookmarks on Home and switches to Home on click
    const crossSearch = screen.getByLabelText(/Search bookmarks or web/i);
    fireEvent.change(crossSearch, { target: { value: 'Hacker' } });
    await waitFor(() => expect(screen.getByText(/Matches on other boards/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Hacker News/i }));
    await waitFor(() => expect(screen.getByText('News')).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Clear search/i));

    fireEvent.click(screen.getByRole('button', { name: 'Work Ops' }));
    await waitFor(() => expect(screen.getByLabelText(/Board actions for Work Ops/i)).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Board actions for Work Ops/i));
    fireEvent.click(screen.getByLabelText(/Delete board Work Ops/i));
    fireEvent.click(screen.getByRole('button', { name: /Move to Trash/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Work Ops' })).toBeNull());

    // Open Trash from TopBar icon, filter, and restore deleted board, then delete & empty trash
    fireEvent.click(screen.getByLabelText(/Open Trash/i));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Restore$/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: /^Boards$/i }));
    fireEvent.click(screen.getByRole('tab', { name: /^All$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Restore$/i }));
    await waitFor(() => expect(screen.getByText(/Trash is empty/i)).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Close Trash/i));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Work Ops' })).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/Board actions for Work Ops/i));
    fireEvent.click(screen.getByLabelText(/Delete board Work Ops/i));
    fireEvent.click(screen.getByRole('button', { name: /Move to Trash/i }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Work Ops' })).toBeNull());
    fireEvent.click(screen.getByLabelText(/Open Trash/i));
    await waitFor(() => expect(screen.getByRole('button', { name: /Empty Trash/i })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Empty Trash/i }));
    await waitFor(() => expect(screen.getByText(/Trash is empty/i)).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/Close Trash/i));

    // Single-board TransferListModal state (Copy only + Cancel)
    fireEvent.click(screen.getByLabelText(/List actions for Dev/i));
    fireEvent.click(screen.getByLabelText(/Move or copy list Dev/i));
    expect(screen.getByText(/Create another board tab/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));

    // Open Settings via simplified User Menu (single Settings item), change Appearance & Preferences, save
    fireEvent.click(screen.getByLabelText(/User menu/i));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Settings$/i }));
    fireEvent.change(screen.getByLabelText(/^Theme$/i), { target: { value: 'dark' } });
    fireEvent.change(screen.getByLabelText(/Desktop Columns/i), { target: { value: '3' } });
    fireEvent.click(screen.getByLabelText(/List title font size Large/i));
    fireEvent.click(screen.getByLabelText(/Bookmark title font size Small/i));

    fireEvent.click(screen.getByRole('tab', { name: /^Preferences$/i }));
    fireEvent.change(screen.getByLabelText(/Sort all links/i), { target: { value: 'alpha-asc' } });
    fireEvent.change(screen.getByLabelText(/Open links in/i), { target: { value: 'current' } });
    fireEvent.change(screen.getByLabelText(/Default startup board/i), {
      target: { value: 'first' },
    });
    fireEvent.change(screen.getByLabelText(/Web Search Engine/i), { target: { value: 'Google' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => expect(onThemeChange).toHaveBeenCalledWith('dark'));

    // Open Settings -> Import / Export tab
    fireEvent.click(screen.getByLabelText(/User menu/i));
    fireEvent.click(screen.getByRole('menuitem', { name: /^Settings$/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Import \/ Export/i }));
    expect(screen.getByText(/Export as HTML File/i)).toBeTruthy();

    // Switch to Invites tab, create & revoke an invite
    fireEvent.click(screen.getByRole('tab', { name: /^Invites$/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Create Invite/i })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole('button', { name: /Create Invite/i }));
    await waitFor(() =>
      expect((screen.getByLabelText(/Generated invite code/i) as HTMLInputElement).value).toBe(
        'new-invite-code-12345678',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Code$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Link$/i }));
    fireEvent.click(screen.getByLabelText(/Revoke invite new-in/i));
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));

    // Find Broken Links via User Menu -> marks broken link with strikethrough and clears cleanly
    fireEvent.click(screen.getByLabelText(/User menu/i));
    fireEvent.click(screen.getByRole('menuitem', { name: /Find Broken Links/i }));
    await waitFor(() => expect(screen.getByText(/Found 1 broken link/i)).toBeTruthy());
    expect(screen.getByText('Hacker News').className).toContain('line-through');
    fireEvent.click(screen.getByRole('button', { name: /^Clear$/i }));
    expect(screen.getByText('Hacker News').className).not.toContain('line-through');

    // Open About & Disclaimer modal via clickable SBM logo
    fireEvent.click(screen.getByLabelText(/About SBM/i));
    expect(screen.getByText(/GitHub Repository/i)).toBeTruthy();
    expect(screen.getByText(/Disclaimer/i, { selector: 'p' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));

    // Trigger Refresh Icon Cache from User Menu
    fireEvent.click(screen.getByLabelText(/User menu/i));
    fireEvent.click(screen.getByRole('menuitem', { name: /Refresh Icon Cache/i }));

    // Visibility change triggers 304 check
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  it('supports keyboard navigation (/, arrows, Enter, Esc), bookmarklet capture, and Fetch Title', async () => {
    const ws = makeWorkspace();
    const fetchMock = mockWorkspaceFetch(ws);
    const origImpl = fetchMock.getMockImplementation();
    if (!origImpl) throw new Error('Expected mock implementation');
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/metadata?')) {
        return new Response(JSON.stringify({ title: 'Fetched Page Title' }), { status: 200 });
      }
      return origImpl(input, init);
    });
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    // Simulate bookmarklet query params
    window.history.replaceState({}, '', '/?addUrl=https://example.com&addTitle=Example');

    render(
      <WorkspaceView
        user={USER}
        backendVersion="0.1.0"
        onThemeChange={vi.fn()}
        onLogout={vi.fn()}
      />,
    );

    // Bookmarklet auto-opens Add Bookmark modal pre-filled
    await waitFor(() => {
      expect((screen.getByLabelText(/^URL$/i) as HTMLInputElement).value).toBe(
        'https://example.com',
      );
      expect((screen.getByLabelText(/^Title$/i) as HTMLInputElement).value).toBe('Example');
    });

    // Click Fetch Title button
    fireEvent.click(screen.getByRole('button', { name: /Fetch Title/i }));
    await waitFor(() => {
      expect((screen.getByLabelText(/^Title$/i) as HTMLInputElement).value).toBe(
        'Fetched Page Title',
      );
    });

    // Escape closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // '/' focuses search, typing filters, ArrowDown + Enter opens highlighted bookmark
    fireEvent.keyDown(window, { key: '/' });
    const searchInput = screen.getByLabelText(/Search bookmarks or web/i);
    expect(document.activeElement).toBe(searchInput);

    fireEvent.change(searchInput, { target: { value: 'MDN' } });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    const searchForm = searchInput.closest('form');
    if (searchForm) fireEvent.submit(searchForm);
    expect(openSpy).toHaveBeenCalledWith(
      'https://developer.mozilla.org',
      '_blank',
      'noopener,noreferrer',
    );

    // Escape clears search
    fireEvent.keyDown(window, { key: 'Escape' });
    expect((searchInput as HTMLInputElement).value).toBe('');
  });
});
