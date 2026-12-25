// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UserPublic, WorkspacePayload } from '@sbm/shared';
import { WorkspaceView } from '../components/WorkspaceView';
import { clearCsrfToken } from '../api/client';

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

describe('WorkspaceView', () => {
  afterEach(() => {
    cleanup();
    clearCsrfToken();
    vi.restoreAllMocks();
  });

  it('renders boards, quick links, lists, filters via search, and supports CRUD + Undo toast', async () => {
    const ws = makeWorkspace();
    const list1Id = '00000000-0000-4000-8000-000000000020';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url === '/api/workspace') {
        return new Response(JSON.stringify(ws), { status: 200, headers: { ETag: '"e1"' } });
      }
      if (url === '/api/auth/csrf') {
        return new Response(JSON.stringify({ csrfToken: 'c'.repeat(64) }), { status: 200 });
      }
      if (url === '/api/config' && method === 'PATCH') {
        const patch = JSON.parse(String(init?.body));
        ws.config = { ...ws.config, ...patch };
        return new Response(JSON.stringify({ config: ws.config }), { status: 200 });
      }
      if (url === '/api/lists' && method === 'POST') {
        const body = JSON.parse(String(init?.body));
        const newList = {
          id: '00000000-0000-4000-8000-000000000099',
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
      if (url === `/api/lists/${list1Id}` && method === 'PATCH') {
        const patch = JSON.parse(String(init?.body));
        ws.lists[list1Id] = { ...ws.lists[list1Id], ...patch };
        return new Response(JSON.stringify({ list: ws.lists[list1Id] }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });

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
      expect(screen.getByText('Hacker News')).toBeTruthy();
      expect(screen.getByText('GitHub')).toBeTruthy();
    });

    // Filter via search
    const searchInput = screen.getByLabelText(/Search bookmarks or web/i);
    fireEvent.change(searchInput, { target: { value: 'Hacker' } });
    expect(screen.queryByText('MDN')).toBeNull();
    expect(screen.getByText('Hacker News')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Clear search/i));
    expect(screen.getByText('MDN')).toBeTruthy();

    // Create new list
    fireEvent.click(screen.getByRole('button', { name: /New List/i }));
    fireEvent.change(screen.getByLabelText(/List Title/i), { target: { value: 'Homelab' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(screen.getByText('Homelab')).toBeTruthy();
    });

    // Delete bookmark & click Undo toast
    fireEvent.click(screen.getByLabelText(/Delete bookmark MDN/i));
    await waitFor(() => {
      expect(screen.getByText(/Deleted "MDN"/i)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Undo/i }));
    await waitFor(() => {
      expect(screen.getByText('MDN')).toBeTruthy();
    });

    // Toggle theme
    fireEvent.click(screen.getByLabelText(/Toggle theme/i));
    await waitFor(() => {
      expect(onThemeChange).toHaveBeenCalledWith('dark');
    });

    // Open & close Settings modal showing versions
    fireEvent.click(screen.getByLabelText(/Settings/i));
    expect(screen.getByText(/Frontend v0\.1\.0 · Backend v0\.1\.0/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Close modal/i));
  });
});
