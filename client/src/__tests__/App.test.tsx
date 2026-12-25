// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

describe('App', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays frontend and backend versions from /api/health', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'ok', version: '0.1.0' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<App />);
    expect(screen.getByText(/SBM — Simple Bookmark Manager/i)).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText(/Frontend v0\.1\.0 · Backend v0\.1\.0/)).toBeTruthy();
    });
  });

  it('shows offline when /api/health fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('network error'));

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Backend voffline/)).toBeTruthy();
    });
  });
});
