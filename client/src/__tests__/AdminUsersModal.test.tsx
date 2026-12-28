// @vitest-environment jsdom

import type { UserPublic } from '@sbm/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCsrfToken } from '../api/client';
import { AdminUsersModal } from '../components/AdminUsersModal';

const ADMIN: UserPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'alice',
  role: 'admin',
  createdAt: '2026-01-01T10:00:00.000Z',
  blocked: false,
  lastActiveAt: '2026-12-26T10:00:00.000Z',
};

const BOB: UserPublic = {
  id: '00000000-0000-4000-8000-000000000002',
  username: 'bob',
  role: 'user',
  createdAt: '2026-01-02T10:00:00.000Z',
  blocked: false,
  lastActiveAt: '2026-01-05T10:00:00.000Z',
};

describe('AdminUsersModal', () => {
  afterEach(() => {
    cleanup();
    clearCsrfToken();
    vi.restoreAllMocks();
  });

  it('lists users with last activity, blocks/unblocks, deletes, and prunes dormant users', async () => {
    let users: UserPublic[] = [ADMIN, { ...BOB }];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url === '/api/auth/csrf') {
        return new Response(JSON.stringify({ csrfToken: 'c'.repeat(64) }), { status: 200 });
      }
      if (url === '/api/auth/admin/users' && method === 'GET') {
        return new Response(JSON.stringify({ users }), { status: 200 });
      }
      if (url === `/api/auth/admin/users/${BOB.id}` && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as { blocked: boolean };
        users = users.map((u) => (u.id === BOB.id ? { ...u, blocked: body.blocked } : u));
        return new Response(JSON.stringify({ user: users.find((u) => u.id === BOB.id) }), {
          status: 200,
        });
      }
      if (url === `/api/auth/admin/users/${BOB.id}` && method === 'DELETE') {
        users = users.filter((u) => u.id !== BOB.id);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url === '/api/auth/admin/users/prune' && method === 'POST') {
        return new Response(JSON.stringify({ removedCount: 0, removedUsernames: [] }), {
          status: 200,
        });
      }
      return new Response('{}', { status: 404 });
    });

    const onClose = vi.fn();
    render(<AdminUsersModal currentUserId={ADMIN.id} onClose={onClose} />);

    await waitFor(() => expect(screen.getByText('bob')).toBeTruthy());
    expect(screen.getAllByText(/Last activity:/i).length).toBe(2);

    // Block and unblock Bob
    fireEvent.click(screen.getByRole('button', { name: /^Block$/i }));
    await waitFor(() => expect(screen.getByText(/Blocked "bob"/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /^Unblock$/i }));
    await waitFor(() => expect(screen.getByText(/Unblocked "bob"/i)).toBeTruthy());

    // Delete Bob with confirmation
    fireEvent.click(screen.getByLabelText(/Delete user bob/i));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Delete/i }));
    await waitFor(() => expect(screen.getByText(/Deleted user "bob"/i)).toBeTruthy());

    // Prune dormant users
    fireEvent.change(screen.getByLabelText(/Inactive for at least/i), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: /^Remove Dormant Users$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Remove/i }));
    await waitFor(() => expect(screen.getByText(/No dormant users found/i)).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
