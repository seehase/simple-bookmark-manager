// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCALE_REGISTRY, I18nProvider, translate } from '../i18n';
import { en } from '../i18n/locales/en';
import { ExportHtmlModal } from '../components/ExportHtmlModal';

describe('i18n & ExportHtmlModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('has complete key parity across all 5 locales and supports variable interpolation', () => {
    const enKeys = Object.keys(en).sort();
    expect(LOCALE_REGISTRY.map((l) => l.code)).toEqual(['en', 'de', 'fr', 'es', 'nl']);
    for (const loc of LOCALE_REGISTRY) {
      expect(Object.keys(loc.messages).sort()).toEqual(enKeys);
    }
    expect(translate('de', 'exportHtml.boardPrefix', { title: 'Arbeit' })).toBe('Board: Arbeit');
    expect(translate('fr', 'exportHtml.allBoards', { count: 3 })).toBe('Tous les tableaux (3)');
    expect(translate('nl', 'settings.title')).toBe('Instellingen');
    expect(translate('es', 'auth.signIn')).toBe('Iniciar sesión');
  });

  it('renders ExportHtmlModal in selected locale and updates download URL dynamically', () => {
    const boards = [
      { id: '00000000-0000-4000-8000-000000000010', title: 'Home', columns: [[]] },
      { id: '00000000-0000-4000-8000-000000000011', title: 'Work', columns: [[]] },
    ];
    const config = {
      schemaVersion: 1 as const,
      theme: 'dark' as const,
      columnCount: 4,
      openLinksInNewTab: true,
      showListBorders: true,
      listTitleSize: 'md' as const,
      bookmarkTitleSize: 'md' as const,
      showQuickLinks: true,
      sortMode: 'manual' as const,
      newBookmarkPosition: 'top' as const,
      language: 'de' as const,
      defaultBoardMode: 'last' as const,
      searchEngine: { name: 'DuckDuckGo', urlTemplate: 'https://duckduckgo.com/?q=%s' },
      quickLinks: [],
      activeBoardId: boards[0].id,
      boards,
    };

    const onClose = vi.fn();
    render(
      <I18nProvider initialLocale="de">
        <ExportHtmlModal
          boards={boards}
          initialBoardId={boards[0].id}
          config={config}
          onClose={onClose}
        />
      </I18nProvider>,
    );

    expect(screen.getByText('Offline-Startseite exportieren')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Umfang'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Design'), { target: { value: 'light' } });
    for (const cb of screen.getAllByRole('checkbox')) {
      fireEvent.click(cb);
    }

    const link = screen.getByRole('link', { name: /HTML herunterladen/i });
    expect(link.getAttribute('href')).toBe(
      '/api/export/static-html?boardId=all&theme=light&quickLinks=false&search=false&embedIcons=false&newTab=false',
    );
    fireEvent.click(link);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
