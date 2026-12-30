import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSafeHttpUrl, type RegistrationMode } from '@sbm/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..');

/**
 * Loads key=value pairs from .env.local (or ENV_FILE) when not in production,
 * without overwriting already-set environment variables.
 */
export function loadLocalEnvFile(envFilePath?: string): void {
  if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') {
    return;
  }
  const target = envFilePath ?? process.env.ENV_FILE ?? path.join(repoRoot, '.env.local');
  if (!fs.existsSync(target)) {
    return;
  }
  const content = fs.readFileSync(target, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  dataDir: string;
  trustProxy: boolean | number;
  registrationMode: RegistrationMode;
  inviteExpiryDays: number;
  cookieSecure: boolean;
  corsOrigin: string;
  sessionSecret: string;
  version: string;
  clientDistDir: string;
  maxUsers: number;
  maxBoardsPerUser: number;
  maxListsPerUser: number;
  maxBookmarksPerUser: number;
  maxUserStorageMb: number;
  maxFaviconCacheMb: number;
  maxFaviconCacheHosts: number;
  maxDataVolumeGb: number;
  allowIconUploads: boolean;
  allowIconUrlProxy: boolean;
  requirePowOnRegister: boolean;
  powDifficulty: number;
  publicUrl: string;
  allowSearchIndexing: boolean;
}

function parsePublicUrl(raw: string | undefined): string {
  if (raw === undefined) return '';
  const trimmed = raw.trim();
  if (!trimmed || !isSafeHttpUrl(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

function parseIntEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function parseBoolEnv(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return fallback;
}

function parseTrustProxy(raw: string | undefined, nodeEnv: string): boolean | number {
  if (raw === undefined || raw.trim() === '') {
    return nodeEnv === 'production' ? 1 : false;
  }
  const v = raw.trim().toLowerCase();
  if (v === 'true') return 1;
  if (v === 'false' || v === '0') return false;
  const num = Number(v);
  if (Number.isInteger(num) && num >= 1 && num <= 10) return num;
  return nodeEnv === 'production' ? 1 : false;
}

export function resolvePackageVersion(): string {
  const serverPkgPath = path.resolve(__dirname, '..', 'package.json');
  try {
    const parsed = JSON.parse(fs.readFileSync(serverPkgPath, 'utf-8')) as { version?: string };
    return parsed.version ?? '0.1.0';
  } catch {
    return '0.1.0';
  }
}

function resolveSessionSecret(dataDir: string): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 32) {
    return process.env.SESSION_SECRET.trim();
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const secretPath = path.join(dataDir, '.session-secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf-8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretPath, `${generated}\n`, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // Fallback to ephemeral in-memory secret if disk is read-only
    console.warn('Generating ephemeral session secret. Instance-isolated!');
  }
  return generated;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  loadLocalEnvFile();

  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const defaultHost = nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1';
  const host = overrides.host ?? process.env.HOST ?? defaultHost;
  const port = overrides.port ?? Number(process.env.PORT ?? 3333);

  const rawDataDir = overrides.dataDir ?? process.env.DATA_DIR ?? path.join(repoRoot, 'data-local');
  const dataDir = path.isAbsolute(rawDataDir) ? rawDataDir : path.resolve(repoRoot, rawDataDir);

  const rawRegMode = (process.env.REGISTRATION_MODE ?? '').toLowerCase();
  const rawLegacyReg = (process.env.ALLOW_REGISTRATION ?? '').toLowerCase();
  let registrationMode: RegistrationMode = 'invite';
  if (overrides.registrationMode) {
    registrationMode = overrides.registrationMode;
  } else if (rawRegMode === 'open' || rawRegMode === 'invite') {
    registrationMode = rawRegMode;
  } else if (rawLegacyReg === 'true') {
    registrationMode = 'open';
  }

  const parsedExpiry = Number(process.env.INVITE_EXPIRY_DAYS ?? 7);
  const inviteExpiryDays =
    overrides.inviteExpiryDays ??
    (Number.isFinite(parsedExpiry) && parsedExpiry >= 1 && parsedExpiry <= 365
      ? Math.floor(parsedExpiry)
      : 7);

  const cookieSecure =
    overrides.cookieSecure ??
    (process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : false);

  const corsOrigin = overrides.corsOrigin ?? process.env.CORS_ORIGIN ?? 'http://localhost:5173';

  const sessionSecret = overrides.sessionSecret ?? resolveSessionSecret(dataDir);
  const version = overrides.version ?? resolvePackageVersion();
  const clientDistDir = overrides.clientDistDir ?? path.join(repoRoot, 'client', 'dist');

  const trustProxy = overrides.trustProxy ?? parseTrustProxy(process.env.TRUST_PROXY, nodeEnv);
  const maxUsers = overrides.maxUsers ?? parseIntEnv(process.env.MAX_USERS, 500, 0, 100_000);
  const maxBoardsPerUser =
    overrides.maxBoardsPerUser ?? parseIntEnv(process.env.MAX_BOARDS_PER_USER, 5, 1, 30);
  const maxListsPerUser =
    overrides.maxListsPerUser ?? parseIntEnv(process.env.MAX_LISTS_PER_USER, 50, 1, 500);
  const maxBookmarksPerUser =
    overrides.maxBookmarksPerUser ??
    parseIntEnv(process.env.MAX_BOOKMARKS_PER_USER, 1000, 10, 50_000);
  const maxUserStorageMb =
    overrides.maxUserStorageMb ?? parseIntEnv(process.env.MAX_USER_STORAGE_MB, 10, 1, 1024);
  const maxFaviconCacheMb =
    overrides.maxFaviconCacheMb ?? parseIntEnv(process.env.MAX_FAVICON_CACHE_MB, 100, 5, 2048);
  const maxFaviconCacheHosts =
    overrides.maxFaviconCacheHosts ??
    parseIntEnv(process.env.MAX_FAVICON_CACHE_HOSTS, 5000, 50, 100_000);
  const maxDataVolumeGb =
    overrides.maxDataVolumeGb ?? parseIntEnv(process.env.MAX_DATA_VOLUME_GB, 5, 1, 500);
  const allowIconUploads =
    overrides.allowIconUploads ?? parseBoolEnv(process.env.ALLOW_ICON_UPLOADS, false);
  const allowIconUrlProxy =
    overrides.allowIconUrlProxy ?? parseBoolEnv(process.env.ALLOW_ICON_URL_PROXY, false);
  const requirePowOnRegister =
    overrides.requirePowOnRegister ??
    parseBoolEnv(process.env.REQUIRE_POW_ON_REGISTER, nodeEnv !== 'test');
  const powDifficulty = overrides.powDifficulty ?? parseIntEnv(process.env.POW_DIFFICULTY, 4, 1, 6);
  const publicUrl = parsePublicUrl(overrides.publicUrl ?? process.env.PUBLIC_URL);
  const allowSearchIndexing =
    overrides.allowSearchIndexing ??
    parseBoolEnv(process.env.ALLOW_SEARCH_INDEXING, Boolean(publicUrl));

  return {
    nodeEnv,
    host,
    port,
    dataDir,
    trustProxy,
    registrationMode,
    inviteExpiryDays,
    cookieSecure,
    corsOrigin,
    sessionSecret,
    version,
    clientDistDir,
    maxUsers,
    maxBoardsPerUser,
    maxListsPerUser,
    maxBookmarksPerUser,
    maxUserStorageMb,
    maxFaviconCacheMb,
    maxFaviconCacheHosts,
    maxDataVolumeGb,
    allowIconUploads,
    allowIconUrlProxy,
    requirePowOnRegister,
    powDifficulty,
    publicUrl,
    allowSearchIndexing,
  };
}
