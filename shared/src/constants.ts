export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Strictly allows only http:// and https:// URLs to prevent javascript:, data:, file:, etc.
 */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const ALLOWED_LUCIDE_ICONS = [
  'bookmark',
  'globe',
  'star',
  'heart',
  'home',
  'folder',
  'code-2',
  'terminal',
  'server',
  'database',
  'cloud',
  'mail',
  'message-square',
  'newspaper',
  'shopping-cart',
  'music',
  'film',
  'book-open',
  'briefcase',
  'wrench',
  'settings',
  'shield',
  'cpu',
  'gamepad-2',
  'camera',
  'calendar',
  'credit-card',
  'map-pin',
  'rocket',
  'zap',
] as const;

export type AllowedLucideIcon = (typeof ALLOWED_LUCIDE_ICONS)[number];

export const SUPPORTED_LOCALES = ['en', 'de', 'fr', 'es', 'nl'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
