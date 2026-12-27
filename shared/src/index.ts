import { z } from 'zod';

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(UUID_REGEX, 'Invalid UUID format');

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

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .min(1, 'URL is required')
  .max(2048, 'URL is too long')
  .refine(isSafeHttpUrl, 'URL must start with http:// or https://');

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

export const iconConfigSchema = z
  .object({
    type: z.enum(['auto', 'emoji', 'lucide', 'url', 'upload']).default('auto'),
    value: z.string().max(2048).default(''),
  })
  .superRefine((val, ctx) => {
    if (
      val.type === 'lucide' &&
      val.value &&
      !ALLOWED_LUCIDE_ICONS.includes(val.value as AllowedLucideIcon)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Unsupported lucide icon name',
      });
    }
    if (val.type === 'url' && val.value && !isSafeHttpUrl(val.value)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Icon URL must start with http:// or https://',
      });
    }
    if (val.type === 'upload' && val.value && !UUID_REGEX.test(val.value)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid uploaded icon ID',
      });
    }
  });

export type IconConfig = z.infer<typeof iconConfigSchema>;

export const bookmarkItemSchema = z.object({
  id: uuidSchema,
  title: z.string().trim().min(1, 'Title is required').max(120),
  url: safeHttpUrlSchema,
  icon: iconConfigSchema.default({ type: 'auto', value: '' }),
  notes: z.string().trim().max(300).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});

export type BookmarkItem = z.infer<typeof bookmarkItemSchema>;

export const LIST_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export const bookmarkListSchema = z.object({
  id: uuidSchema,
  title: z.string().trim().min(1, 'List title is required').max(80),
  color: z.string().regex(LIST_COLOR_REGEX, 'Invalid hex color').default('#3b82f6'),
  icon: iconConfigSchema.default({ type: 'auto', value: '' }),
  collapsed: z.boolean().default(false),
  items: z.array(bookmarkItemSchema).max(500).default([]),
});

export type BookmarkList = z.infer<typeof bookmarkListSchema>;

export const quickLinkSchema = z.object({
  id: uuidSchema,
  title: z.string().trim().min(1, 'Title is required').max(60),
  url: safeHttpUrlSchema,
  icon: iconConfigSchema.default({ type: 'auto', value: '' }),
});

export type QuickLink = z.infer<typeof quickLinkSchema>;

export const searchEngineSchema = z.object({
  name: z.string().trim().min(1).max(40),
  urlTemplate: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .refine(
      (tpl) => tpl.includes('%s') && isSafeHttpUrl(tpl.replace('%s', 'test')),
      'Search engine template must be an http(s) URL containing %s',
    ),
});

export type SearchEngine = z.infer<typeof searchEngineSchema>;

export const boardSchema = z.object({
  id: uuidSchema,
  title: z.string().trim().min(1, 'Board title is required').max(60),
  columns: z.array(z.array(uuidSchema)).min(1).max(6),
});

export type Board = z.infer<typeof boardSchema>;

export const fontSizeOptionSchema = z.enum(['sm', 'md', 'lg']);
export type FontSizeOption = z.infer<typeof fontSizeOptionSchema>;

export const sortModeSchema = z.enum(['manual', 'alpha-asc', 'alpha-desc']);
export type SortMode = z.infer<typeof sortModeSchema>;

export const newBookmarkPositionSchema = z.enum(['top', 'bottom']);
export type NewBookmarkPosition = z.infer<typeof newBookmarkPositionSchema>;

export const SUPPORTED_LOCALES = ['en', 'de', 'fr', 'es', 'nl'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export const localeSchema = z.enum(SUPPORTED_LOCALES);

export const userConfigSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  theme: z.enum(['light', 'dark', 'system']).default('system'),
  columnCount: z.number().int().min(1).max(6).default(4),
  openLinksInNewTab: z.boolean().default(true),
  showListBorders: z.boolean().default(true),
  listTitleSize: fontSizeOptionSchema.default('md'),
  bookmarkTitleSize: fontSizeOptionSchema.default('md'),
  showQuickLinks: z.boolean().default(true),
  sortMode: sortModeSchema.default('manual'),
  newBookmarkPosition: newBookmarkPositionSchema.default('top'),
  language: localeSchema.default('en'),
  defaultBoardMode: z.enum(['last', 'first']).default('last'),
  searchEngine: searchEngineSchema.default({
    name: 'DuckDuckGo',
    urlTemplate: 'https://duckduckgo.com/?q=%s',
  }),
  quickLinks: z.array(quickLinkSchema).max(24).default([]),
  activeBoardId: uuidSchema,
  boards: z.array(boardSchema).min(1).max(30),
});

export type UserConfig = z.infer<typeof userConfigSchema>;

export const userPublicSchema = z.object({
  id: uuidSchema,
  username: z.string().min(2).max(40),
  role: z.enum(['admin', 'user']),
  createdAt: z.string(),
  blocked: z.boolean().optional(),
  lastActiveAt: z.string().optional(),
});

export type UserPublic = z.infer<typeof userPublicSchema>;

export interface WorkspacePayload {
  config: UserConfig;
  lists: Record<string, BookmarkList>;
}

export interface HealthResponse {
  status: 'ok';
  version: string;
}

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be at most 32 characters')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, ., _, and -');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters (12+ recommended)')
  .max(128, 'Password must be at most 128 characters');

export type RegistrationMode = 'invite' | 'open';

export const inviteCodeSchema = z
  .string()
  .trim()
  .min(8, 'Invite code is required')
  .max(128, 'Invalid invite code');

export interface AuthConfigResponse {
  registrationMode: RegistrationMode;
  needsBootstrap: boolean;
  bootstrapInviteIssued: boolean;
  inviteExpiryDays: number;
  requirePow?: boolean;
  allowIconUploads?: boolean;
  allowIconUrlProxy?: boolean;
}

export interface PowChallengeResponse {
  challenge: string;
  salt: string;
  difficulty: number;
  expiresAt: number;
  issuedAt: number;
  signature: string;
}

export interface PowSolution extends PowChallengeResponse {
  nonce: number;
}

export interface InviteSummary {
  id: string;
  codePreview: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  status: 'active' | 'used' | 'expired';
  usedBy?: string;
  usedAt?: string;
}

export const trashBoardEntrySchema = z.object({
  id: uuidSchema,
  type: z.literal('board'),
  deletedAt: z.string(),
  board: boardSchema,
  lists: z.array(bookmarkListSchema),
});

export const trashListEntrySchema = z.object({
  id: uuidSchema,
  type: z.literal('list'),
  deletedAt: z.string(),
  sourceBoardId: uuidSchema,
  sourceBoardTitle: z.string().max(60),
  columnIndex: z.number().int().min(0).max(5),
  list: bookmarkListSchema,
});

export const trashBookmarkEntrySchema = z.object({
  id: uuidSchema,
  type: z.literal('bookmark'),
  deletedAt: z.string(),
  sourceListId: uuidSchema,
  sourceListTitle: z.string().max(80),
  item: bookmarkItemSchema,
});

export const trashEntrySchema = z.discriminatedUnion('type', [
  trashBoardEntrySchema,
  trashListEntrySchema,
  trashBookmarkEntrySchema,
]);

export type TrashEntry = z.infer<typeof trashEntrySchema>;
