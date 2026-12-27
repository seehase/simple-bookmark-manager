// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelpDocsModal } from '../components/HelpDocsModal';

describe('HelpDocsModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads docs list, renders markdown blocks, and navigates internal .md sub-pages', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('/api/docs?')) {
        return new Response(
          JSON.stringify({
            pages: [
              { slug: 'user-guide', title: 'User Guide', description: 'Main help' },
              { slug: 'local-container', title: 'Local Docker & Podman', description: 'Run local' },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.startsWith('/api/docs/user-guide')) {
        return new Response(
          JSON.stringify({
            slug: 'user-guide',
            title: 'User Guide',
            content: [
              '# Welcome to SBM',
              '',
              'Read the **bold** and `inline code` guide.',
              '',
              '> Tip: Use drag and drop.',
              '',
              '- Item one',
              '- Item two',
              '',
              '1. Step one',
              '2. Step two',
              '',
              '| Col A | Col B |',
              '| --- | --- |',
              '| Val 1 | Val 2 |',
              '',
              '```bash',
              'npm run dev',
              '```',
              '',
              'See [Local Container Guide](local-container.md) or [GitHub](https://github.com/seehase/simple-bookmark-manager).',
            ].join('\n'),
          }),
          { status: 200 },
        );
      }
      if (url.startsWith('/api/docs/local-container')) {
        return new Response(
          JSON.stringify({
            slug: 'local-container',
            title: 'Local Docker & Podman',
            content: '# Local Container Guide\n\nRun with `docker compose up -d`.',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const onClose = vi.fn();
    render(<HelpDocsModal onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByText('Welcome to SBM')).toBeTruthy();
    });

    // Verify table, code block, blockquote, lists, external link
    expect(screen.getByText('Val 1')).toBeTruthy();
    expect(screen.getByText('npm run dev')).toBeTruthy();
    expect(screen.getByText('Tip: Use drag and drop.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'GitHub' }).getAttribute('href')).toBe(
      'https://github.com/seehase/simple-bookmark-manager',
    );

    // Click internal .md cross-link to switch sub-page
    fireEvent.click(screen.getByRole('button', { name: 'Local Container Guide' }));
    await waitFor(() => {
      expect(screen.getByText('Local Container Guide')).toBeTruthy();
      expect(screen.getByText('docker compose up -d')).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText(/Close/i));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
