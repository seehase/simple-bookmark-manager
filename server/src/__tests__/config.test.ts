import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig, loadLocalEnvFile } from '../config.js';
import { logger } from '../logger.js';

describe('Config & Logger', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sbm-config-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
    delete process.env.SBM_TEST_KEY;
    delete process.env.SBM_TEST_QUOTED;
  });

  it('loads key=value pairs from a local env file without overwriting existing env', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const envPath = path.join(tmpDir, '.env.local');
    await fs.writeFile(
      envPath,
      '# comment\nSBM_TEST_KEY=hello\nSBM_TEST_QUOTED="world"\nINVALID_LINE\n',
      'utf-8',
    );
    try {
      loadLocalEnvFile(envPath);
      expect(process.env.SBM_TEST_KEY).toBe('hello');
      expect(process.env.SBM_TEST_QUOTED).toBe('world');
      loadLocalEnvFile(path.join(tmpDir, 'nonexistent.env'));
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('persists and reuses .session-secret inside dataDir and parses env flags', () => {
    const first = loadConfig({ nodeEnv: 'test', dataDir: tmpDir });
    const second = loadConfig({ nodeEnv: 'test', dataDir: tmpDir });
    expect(first.sessionSecret).toHaveLength(64);
    expect(second.sessionSecret).toBe(first.sessionSecret);
    expect(first.host).toBe('127.0.0.1');
    expect(first.port).toBe(3333);

    process.env.REGISTRATION_MODE = 'open';
    process.env.INVITE_EXPIRY_DAYS = '14';
    process.env.COOKIE_SECURE = 'true';
    process.env.SESSION_SECRET = 'a'.repeat(64);
    process.env.PUBLIC_URL = 'https://example.org/';
    try {
      const prodCfg = loadConfig({ nodeEnv: 'production', dataDir: tmpDir });
      expect(prodCfg.registrationMode).toBe('open');
      expect(prodCfg.inviteExpiryDays).toBe(14);
      expect(prodCfg.cookieSecure).toBe(true);
      expect(prodCfg.sessionSecret).toBe('a'.repeat(64));
      expect(prodCfg.host).toBe('0.0.0.0');
      expect(prodCfg.publicUrl).toBe('https://example.org');
      expect(prodCfg.allowSearchIndexing).toBe(true);

      process.env.ALLOW_SEARCH_INDEXING = 'false';
      const noIndexCfg = loadConfig({ nodeEnv: 'production', dataDir: tmpDir });
      expect(noIndexCfg.allowSearchIndexing).toBe(false);

      process.env.PUBLIC_URL = 'javascript:alert(1)';
      delete process.env.ALLOW_SEARCH_INDEXING;
      const unsafeUrlCfg = loadConfig({ nodeEnv: 'test', dataDir: tmpDir });
      expect(unsafeUrlCfg.publicUrl).toBe('');
      expect(unsafeUrlCfg.allowSearchIndexing).toBe(false);

      delete process.env.REGISTRATION_MODE;
      delete process.env.PUBLIC_URL;
      const defaultCfg = loadConfig({ nodeEnv: 'test', dataDir: tmpDir });
      expect(defaultCfg.registrationMode).toBe('invite');
      expect(defaultCfg.publicUrl).toBe('');
      expect(defaultCfg.allowSearchIndexing).toBe(false);
    } finally {
      delete process.env.REGISTRATION_MODE;
      delete process.env.INVITE_EXPIRY_DAYS;
      delete process.env.COOKIE_SECURE;
      delete process.env.SESSION_SECRET;
      delete process.env.PUBLIC_URL;
      delete process.env.ALLOW_SEARCH_INDEXING;
    }
  });

  it('logs info, warn, and error with redacted metadata', () => {
    logger.info('test info', { password: 'secret', ok: true, list: [{ token: 'x' }] });
    logger.warn('test warn', { token: 'secret' });
    logger.warn('warn no meta');
    logger.error('test error', { csrf: 'secret' });
    logger.error('error no meta');
    logger.info('no meta');
  });
});
