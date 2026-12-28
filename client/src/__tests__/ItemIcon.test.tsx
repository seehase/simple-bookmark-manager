// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ItemIcon } from '../components/ItemIcon';

describe('ItemIcon', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders uploaded user icon and falls back to monogram on image error', () => {
    const iconId = '11111111-1111-4111-8111-111111111111';
    const { container } = render(
      <ItemIcon
        icon={{ type: 'upload', value: iconId }}
        title="Backstage"
        url="https://dev.example.com"
      />,
    );

    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    if (!img) return;
    expect(img.getAttribute('src')).toBe(`/api/user-icons/${iconId}`);

    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('B');
  });

  it('renders custom icon URL via proxy and falls back to monogram on image error', () => {
    const iconUrl = 'https://cdn.example.com/logo.png';
    const { container } = render(
      <ItemIcon
        icon={{ type: 'url', value: iconUrl }}
        title="Grafana"
        url="https://grafana.internal.local"
      />,
    );

    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    if (!img) return;
    expect(img.getAttribute('src')).toBe(
      `/api/user-icons/proxy?url=${encodeURIComponent(iconUrl)}`,
    );

    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('G');
  });

  it('renders auto favicon with cacheVersion and skips network for private/local hosts', () => {
    const { container, rerender } = render(
      <ItemIcon title="Docs" url="https://docs.example.com" cacheVersion={42} />,
    );

    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/api/favicon?domain=docs.example.com&label=D&v=42');

    rerender(<ItemIcon title="Router" url="http://192.168.1.1" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('R');
  });

  it('handles emoji-prefixed titles (UTF-16 surrogate pairs) without throwing URIError', () => {
    const { container } = render(
      <ItemIcon title="🚀 Launchpad" url="https://launchpad.example.com" />,
    );
    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    expect(img?.getAttribute('src')).toBe(
      `/api/favicon?domain=launchpad.example.com&label=${encodeURIComponent('🚀')}`,
    );
  });
});
