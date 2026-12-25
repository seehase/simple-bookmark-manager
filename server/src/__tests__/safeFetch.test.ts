import { describe, expect, it } from 'vitest';
import {
  SsrfError,
  assertPublicHostname,
  detectImageContentType,
  extractHtmlTitle,
  isPrivateIp,
} from '../security/safeFetch.js';

describe('safeFetch security helpers', () => {
  it('blocks loopback, RFC1918, cloud metadata, and private IPv6 addresses', () => {
    expect(isPrivateIp('127.0.0.1')).toBe(true);
    expect(isPrivateIp('10.0.0.5')).toBe(true);
    expect(isPrivateIp('172.16.1.1')).toBe(true);
    expect(isPrivateIp('192.168.0.10')).toBe(true);
    expect(isPrivateIp('169.254.169.254')).toBe(true);
    expect(isPrivateIp('100.64.0.1')).toBe(true);
    expect(isPrivateIp('::1')).toBe(true);
    expect(isPrivateIp('fe80::1')).toBe(true);
    expect(isPrivateIp('fc00::1')).toBe(true);
    expect(isPrivateIp('::ffff:127.0.0.1')).toBe(true);

    expect(isPrivateIp('93.184.216.34')).toBe(false);
    expect(isPrivateIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  it('rejects localhost and private IP hostnames', async () => {
    await expect(assertPublicHostname('localhost')).rejects.toThrow(SsrfError);
    await expect(assertPublicHostname('nas.local')).rejects.toThrow(SsrfError);
    await expect(assertPublicHostname('127.0.0.1')).rejects.toThrow(SsrfError);
    await expect(assertPublicHostname('169.254.169.254')).rejects.toThrow(SsrfError);
    await expect(assertPublicHostname('192.168.0.10')).rejects.toThrow(SsrfError);
  });

  it('validates image magic bytes and rejects non-images like SVG/HTML', () => {
    expect(detectImageContentType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toBe('image/png');
    expect(detectImageContentType(Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01]))).toBe(
      'image/x-icon',
    );
    expect(detectImageContentType(Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39]))).toBe('image/gif');
    expect(detectImageContentType(Buffer.from('RIFF1234WEBP'))).toBe('image/webp');
    expect(detectImageContentType(Buffer.from('<svg><script>alert(1)</script></svg>'))).toBeNull();
    expect(detectImageContentType(Buffer.from('hi'))).toBeNull();
  });

  it('extracts and decodes plain-text HTML titles', () => {
    expect(extractHtmlTitle('<html><head><title>  Docs &amp; Guides  </title></head></html>')).toBe(
      'Docs & Guides',
    );
    expect(extractHtmlTitle('<html><body>No title</body></html>')).toBeNull();
  });
});
