// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { clearCsrfToken } from '../api/client';
import { getPasswordStrengthLabel } from '../utils/passwordStrength';

describe('App & AuthView', () => {
  afterEach(() => {
    cleanup();
    clearCsrfToken();
    vi.restoreAllMocks();
  });

  it('renders AuthView when unauthenticated and logs in cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/health') {
        return new Response(JSON.stringify({ status: 'ok', version: '0.1.0' }), { status: 200 });
      }
      if (url === '/api/auth/session') {
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url === '/api/auth/me') {
        return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401 });
      }
      if (url === '/api/auth/config') {
        return new Response(
          JSON.stringify({
            registrationMode: 'invite',
            needsBootstrap: false,
            bootstrapInviteIssued: false,
            inviteExpiryDays: 7,
          }),
          { status: 200 },
        );
      }
      if (url === '/api/auth/csrf') {
        return new Response(JSON.stringify({ csrfToken: 'a'.repeat(64) }), { status: 200 });
      }
      if (url === '/api/auth/login') {
        return new Response(
          JSON.stringify({
            user: {
              id: '00000000-0000-4000-8000-000000000001',
              username: 'alice',
              role: 'admin',
              createdAt: new Date().toISOString(),
            },
          }),
          { status: 200 },
        );
      }
      if (url === '/api/auth/logout') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url === '/api/workspace') {
        const boardId = '00000000-0000-4000-8000-000000000010';
        return new Response(
          JSON.stringify({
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
              defaultBoardMode: 'last',
              searchEngine: { name: 'DuckDuckGo', urlTemplate: 'https://duckduckgo.com/?q=%s' },
              quickLinks: [],
              activeBoardId: boardId,
              boards: [{ id: boardId, title: 'Home', columns: [[], [], [], []] }],
            },
            lists: {},
          }),
          { status: 200, headers: { ETag: '"e1"' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Username/i)).toBeTruthy();
    });
    expect(screen.getByText(/Self-hosted visual bookmark manager/i)).toBeTruthy();
    const ghLink = screen.getByRole('link', { name: /GitHub Repository/i });
    expect(ghLink.getAttribute('href')).toBe('https://github.com/seehase/simple-bookmark-manager');

    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'strong-pass-123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /New List/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText(/User menu/i));
    fireEvent.click(screen.getByRole('menuitem', { name: /Sign Out/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Username/i)).toBeTruthy();
    });
  });

  it('supports bootstrap invite generation, password strength indicator, and register errors', async () => {
    expect(getPasswordStrengthLabel('')).toEqual({ label: '', colorClass: '' });
    expect(getPasswordStrengthLabel('short').label).toMatch(/Too short/);
    expect(getPasswordStrengthLabel('eightchr').label).toMatch(/Fair/);
    expect(getPasswordStrengthLabel('twelve-char-pass').label).toBe('Strong');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/health') {
        return new Response(JSON.stringify({ status: 'ok', version: '0.1.0' }), { status: 200 });
      }
      if (url === '/api/auth/session') {
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url === '/api/auth/me') {
        return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401 });
      }
      if (url === '/api/auth/config') {
        return new Response(
          JSON.stringify({
            registrationMode: 'invite',
            needsBootstrap: true,
            bootstrapInviteIssued: false,
            inviteExpiryDays: 7,
          }),
          { status: 200 },
        );
      }
      if (url === '/api/auth/bootstrap-invite') {
        return new Response(
          JSON.stringify({
            inviteCode: 'bootstrap-code-12345678',
            invite: {
              id: '00000000-0000-4000-8000-000000000099',
              codePreview: 'bootst...5678',
              createdBy: 'bootstrap',
              createdAt: new Date().toISOString(),
              expiresAt: new Date(Date.now() + 86400000).toISOString(),
              status: 'active',
            },
          }),
          { status: 201 },
        );
      }
      if (url === '/api/auth/csrf') {
        return new Response(JSON.stringify({ csrfToken: 'a'.repeat(64) }), { status: 200 });
      }
      if (url === '/api/auth/register') {
        return new Response(JSON.stringify({ error: 'Username is already taken' }), {
          status: 409,
        });
      }
      return new Response('{}', { status: 404 });
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Generate Initial Invite Code/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Generate Initial Invite Code/i }));
    await waitFor(() => {
      expect((screen.getByLabelText(/Invite Code/i) as HTMLInputElement).value).toBe(
        'bootstrap-code-12345678',
      );
    });

    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'alice' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'strong-pass-123' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe('Username is already taken');
    });
  });
});
