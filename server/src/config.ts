import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { RegistrationMode } from '@sbm/shared';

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
  registrationMode: RegistrationMode;
  inviteExpiryDays: number;
  cookieSecure: boolean;
  corsOrigin: string;
  sessionSecret: string;
  version: string;
  clientDistDir: string;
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

  return {
    nodeEnv,
    host,
    port,
    dataDir,
    registrationMode,
    inviteExpiryDays,
    cookieSecure,
    corsOrigin,
    sessionSecret,
    version,
    clientDistDir,
  };
}
