// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../components/LandingPage';
import { DemoWorkspace } from '../components/DemoWorkspace';

describe('LandingPage & DemoWorkspace', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders inviting landing page with screenshot, features, GitHub link, and enters demo mode', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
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
      if (url.startsWith('/api/legal/impressum')) {
        return new Response(
          JSON.stringify({
            slug: 'impressum',
            title: 'Impressum',
            content: '# Impressum\n\nExample Operator',
          }),
          { status: 200 },
        );
      }
      if (url.startsWith('/api/legal')) {
        return new Response(
          JSON.stringify({
            pages: [{ slug: 'impressum', title: 'Impressum' }],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<LandingPage onAuthenticated={vi.fn()} backendVersion="0.3.0" />);

    expect(screen.getByText(/All your bookmarks on one clean, visual board/i)).toBeTruthy();
    const img = screen.getByAltText(/Screenshot of Simple Bookmark Manager board/i);
    expect(img.getAttribute('src')).toBe('/example.png');
    expect(screen.getByRole('link', { name: /View on GitHub/i }).getAttribute('href')).toBe(
      'https://github.com/seehase/simple-bookmark-manager',
    );

    // Optional legal page link appears and opens modal
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Impressum' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Impressum' }));
    await waitFor(() => {
      expect(screen.getByText('Example Operator')).toBeTruthy();
    });
    fireEvent.click(screen.getByLabelText('Close legal notice'));

    // Enter interactive demo sandbox
    fireEvent.click(screen.getByRole('button', { name: /Launch Interactive Demo/i }));
    await waitFor(() => {
      expect(screen.getByText(/Interactive Demo Sandbox/i)).toBeTruthy();
    });

    // Exit back to landing page
    fireEvent.click(screen.getByRole('button', { name: /Back to Welcome/i }));
    expect(screen.getByText(/All your bookmarks on one clean, visual board/i)).toBeTruthy();
  });

  it('enforces the 10-link cap, disables icon uploads, and resets cleanly in DemoWorkspace', () => {
    render(<DemoWorkspace onExitDemo={vi.fn()} />);

    expect(screen.getByTestId('demo-link-counter').textContent).toBe('0/10 added');

    // Add 10 links and verify Upload / Icon URL are absent in modal
    for (let i = 1; i <= 10; i++) {
      fireEvent.click(screen.getByLabelText('Add bookmark to Daily Essentials'));
      if (i === 1) {
        expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Icon URL' })).toBeNull();
      }
      fireEvent.change(screen.getByLabelText(/^URL$/i), {
        target: { value: `https://example${i}.com` },
      });
      fireEvent.change(screen.getByLabelText(/^Title$/i), {
        target: { value: `Demo Link ${i}` },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    }

    expect(screen.getByTestId('demo-link-counter').textContent).toBe('10/10 added');

    // Attempting an 11th link is blocked with a clear notice
    fireEvent.click(screen.getByLabelText('Add bookmark to Daily Essentials'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/Demo limit reached \(10\/10 new links\)/i)).toBeTruthy();

    // Switch board and filter
    fireEvent.click(screen.getByRole('button', { name: 'Developer' }));
    expect(screen.getByText('React Documentation')).toBeTruthy();

    // Reset demo restores initial state (0/10 added, Home board)
    fireEvent.click(screen.getByRole('button', { name: /Reset Demo/i }));
    expect(screen.getByTestId('demo-link-counter').textContent).toBe('0/10 added');
    expect(screen.queryByText('Demo Link 1')).toBeNull();
  });

  it('supports editing, deleting, filtering, collapsing, and list CRUD in DemoWorkspace', () => {
    render(<DemoWorkspace onExitDemo={vi.fn()} />);

    // Filter bookmarks
    const filterInput = screen.getByLabelText('Filter demo bookmarks');
    fireEvent.change(filterInput, { target: { value: 'hacker' } });
    expect(screen.getByText('Hacker News')).toBeTruthy();
    expect(screen.queryByText('Wikipedia')).toBeNull();
    fireEvent.change(filterInput, { target: { value: '' } });

    // Edit an existing bookmark
    fireEvent.click(screen.getByLabelText('Edit bookmark GitHub'));
    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: 'GitHub Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText('GitHub Updated')).toBeTruthy();

    // Delete a bookmark
    fireEvent.click(screen.getByLabelText('Delete bookmark Wikipedia'));
    expect(screen.queryByText('Wikipedia')).toBeNull();

    // Collapse & expand list
    fireEvent.click(screen.getByLabelText('Collapse Daily Essentials'));
    expect(screen.queryByText('GitHub Updated')).toBeNull();
    fireEvent.click(screen.getByLabelText('Expand Daily Essentials'));
    expect(screen.getByText('GitHub Updated')).toBeTruthy();

    // Add a new list
    fireEvent.click(screen.getByRole('button', { name: /New List/i }));
    fireEvent.change(screen.getByLabelText(/List Title/i), { target: { value: 'Sandbox List' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText('Sandbox List')).toBeTruthy();

    // Edit the new list via the list actions menu
    fireEvent.click(screen.getByLabelText('List actions for Sandbox List'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Edit list Sandbox List/i }));
    fireEvent.change(screen.getByLabelText(/List Title/i), {
      target: { value: 'Sandbox List Renamed' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(screen.getByText('Sandbox List Renamed')).toBeTruthy();

    // Delete the new list
    fireEvent.click(screen.getByLabelText('List actions for Sandbox List Renamed'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete list Sandbox List Renamed/i }));
    expect(screen.queryByText('Sandbox List Renamed')).toBeNull();

    // Reset notice & dismiss
    fireEvent.click(screen.getByRole('button', { name: /Reset Demo/i }));
    fireEvent.click(screen.getByLabelText('Dismiss notice'));
    expect(screen.queryByText(/Demo board reset to initial example/i)).toBeNull();
  });
});
