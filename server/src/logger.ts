const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'tokenhash',
  'secret',
  'sessionsecret',
  'cookie',
  'authorization',
  'csrf',
  'csrftoken',
]);

export function redactObject(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactObject);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactObject(val);
      }
    }
    return out;
  }
  return value;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    const payload = meta ? ` ${JSON.stringify(redactObject(meta))}` : '';
    console.log(`[INFO] ${new Date().toISOString()} ${message}${payload}`);
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    const payload = meta ? ` ${JSON.stringify(redactObject(meta))}` : '';
    console.warn(`[WARN] ${new Date().toISOString()} ${message}${payload}`);
  },
  error(message: string, meta?: Record<string, unknown>): void {
    const payload = meta ? ` ${JSON.stringify(redactObject(meta))}` : '';
    console.error(`[ERROR] ${new Date().toISOString()} ${message}${payload}`);
  },
};
