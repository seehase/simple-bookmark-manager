import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  bookmarkItemSchema,
  bookmarkListSchema,
  iconConfigSchema,
  isSafeHttpUrl,
  passwordSchema,
  searchEngineSchema,
  usernameSchema,
} from '../index.js';

describe('Shared Schemas', () => {
  it('allows only http and https URLs', () => {
    expect(isSafeHttpUrl('https://example.com')).toBe(true);
    expect(isSafeHttpUrl('http://192.168.0.10:8080/status')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeHttpUrl('not a url')).toBe(false);
  });

  it('validates bookmark items and lists', () => {
    const item = bookmarkItemSchema.parse({
      id: crypto.randomUUID(),
      title: 'Example',
      url: 'https://example.com',
    });
    expect(item.icon).toEqual({ type: 'auto', value: '' });

    expect(() =>
      bookmarkItemSchema.parse({
        id: crypto.randomUUID(),
        title: 'Bad',
        url: 'javascript:alert(1)',
      }),
    ).toThrow();

    const list = bookmarkListSchema.parse({
      id: crypto.randomUUID(),
      title: 'Dev',
      color: '#3b82f6',
      items: [item],
    });
    expect(list.collapsed).toBe(false);
  });

  it('validates lucide icons, search engines, usernames, and passwords', () => {
    expect(iconConfigSchema.parse({ type: 'lucide', value: 'rocket' }).value).toBe('rocket');
    expect(() => iconConfigSchema.parse({ type: 'lucide', value: 'not-allowed-icon' })).toThrow();
    expect(
      iconConfigSchema.parse({ type: 'url', value: 'https://example.com/icon.png' }).value,
    ).toBe('https://example.com/icon.png');
    expect(() => iconConfigSchema.parse({ type: 'url', value: 'javascript:alert(1)' })).toThrow();
    const validUploadId = crypto.randomUUID();
    expect(iconConfigSchema.parse({ type: 'upload', value: validUploadId }).value).toBe(
      validUploadId,
    );
    expect(() => iconConfigSchema.parse({ type: 'upload', value: '../escape' })).toThrow();

    expect(
      searchEngineSchema.parse({
        name: 'DuckDuckGo',
        urlTemplate: 'https://duckduckgo.com/?q=%s',
      }).name,
    ).toBe('DuckDuckGo');
    expect(() =>
      searchEngineSchema.parse({
        name: 'Bad',
        urlTemplate: 'javascript:alert(%s)',
      }),
    ).toThrow();

    expect(usernameSchema.parse('alice_01')).toBe('alice_01');
    expect(() => usernameSchema.parse('a')).toThrow();
    expect(passwordSchema.parse('long-strong-passphrase!')).toBe('long-strong-passphrase!');
    expect(() => passwordSchema.parse('short')).toThrow();
  });
});
