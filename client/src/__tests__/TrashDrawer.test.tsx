// @vitest-environment jsdom

import type { TrashEntry } from '@sbm/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrashDrawer } from '../components/TrashDrawer';

const ENTRIES: TrashEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000701',
    type: 'bookmark',
    deletedAt: new Date().toISOString(),
    sourceListId: '00000000-0000-4000-8000-000000000020',
    sourceListTitle: 'Dev',
    item: {
      id: '00000000-0000-4000-8000-000000000040',
      title: 'MDN',
      url: 'https://developer.mozilla.org',
      icon: { type: 'auto', value: '' },
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000702',
    type: 'list',
    deletedAt: new Date().toISOString(),
    sourceBoardId: '00000000-0000-4000-8000-000000000010',
    sourceBoardTitle: 'Home',
    columnIndex: 0,
    list: {
      id: '00000000-0000-4000-8000-000000000021',
      title: 'News',
      color: '#10b981',
      icon: { type: 'auto', value: '' },
      collapsed: false,
      items: [],
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000703',
    type: 'board',
    deletedAt: new Date().toISOString(),
    board: {
      id: '00000000-0000-4000-8000-000000000011',
      title: 'Work',
      columns: [[]],
    },
    lists: [],
  },
];

describe('TrashDrawer', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders bookmarks, lists, and boards with filters, restore, permanent delete, and empty', () => {
    const onRestore = vi.fn();
    const onDeletePermanent = vi.fn();
    const onEmpty = vi.fn();
    const onClose = vi.fn();

    render(
      <TrashDrawer
        items={ENTRIES}
        loading={false}
        busyId={null}
        onRestore={onRestore}
        onDeletePermanent={onDeletePermanent}
        onEmpty={onEmpty}
        onClose={onClose}
      />,
    );

    expect(screen.getByText('MDN')).toBeTruthy();
    expect(screen.getByText('News')).toBeTruthy();
    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.getByLabelText(/Drag bookmark MDN to restore/i)).toBeTruthy();
    expect(screen.getByLabelText(/Drag list News to restore/i)).toBeTruthy();

    // Filter tabs
    fireEvent.click(screen.getByRole('tab', { name: /^Bookmarks$/i }));
    expect(screen.getByText('MDN')).toBeTruthy();
    expect(screen.queryByText('News')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /^Lists$/i }));
    expect(screen.getByText('News')).toBeTruthy();
    expect(screen.queryByText('MDN')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /^Boards$/i }));
    expect(screen.getByText('Work')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /^All$/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Restore$/i })[0]);
    expect(onRestore).toHaveBeenCalledWith(ENTRIES[0]);

    fireEvent.click(screen.getByLabelText(/Permanently delete News/i));
    expect(onDeletePermanent).toHaveBeenCalledWith(ENTRIES[1].id);

    fireEvent.click(screen.getByRole('button', { name: /Empty Trash/i }));
    expect(onEmpty).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it('renders loading and empty category states', () => {
    const { rerender } = render(
      <TrashDrawer
        items={[]}
        loading={true}
        busyId={null}
        onRestore={vi.fn()}
        onDeletePermanent={vi.fn()}
        onEmpty={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/Loading Trash/i)).toBeTruthy();

    rerender(
      <TrashDrawer
        items={[ENTRIES[2]]}
        loading={false}
        busyId={null}
        onRestore={vi.fn()}
        onDeletePermanent={vi.fn()}
        onEmpty={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /^Bookmarks$/i }));
    expect(screen.getByText(/No items in this category/i)).toBeTruthy();
  });
});
