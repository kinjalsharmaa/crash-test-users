import { describe, expect, it } from 'vitest';
import { checkLink, isPublicAddress } from '../src/safety/link-checker.ts';

const dns = (map: Record<string, string[]>) => async (host: string) => map[host] ?? Promise.reject(new Error('not found'));
const resolve = dns({ 'example.com': ['93.184.215.14'], 'sneaky.com': ['10.0.0.5'], 'half.com': ['93.184.215.14', '127.0.0.1'], 'v6.com': ['2606:4700::1111'] });
const reason = async (link: string) => { const r = await checkLink(link, resolve); return r.ok ? 'ok' : r.reason; };

describe('link checker', () => {
  it('accepts public http and https links, with or without https://', async () => {
    for (const link of ['https://example.com/a?b=1', 'http://example.com', 'example.com', 'https://v6.com']) expect(await reason(link), link).toBe('ok');
  });
  it('rejects other kinds of link', async () => {
    for (const link of ['ftp://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi']) expect(await reason(link), link).toBe('not_http');
    for (const link of ['', 'two words', 'https://user:pw@example.com']) expect(await reason(link), link).toBe('not_a_link');
  });
  it('rejects localhost, private and cloud metadata addresses, however they are written', async () => {
    for (const link of ['http://localhost', 'localhost:3000', 'http://app.localhost', 'http://127.0.0.1', 'http://2130706433', 'http://0x7f.1', 'http://0177.0.0.1',
      'http://10.0.0.1', 'http://172.16.0.1', 'http://192.168.1.1', 'http://169.254.169.254/latest/meta-data', 'http://metadata.google.internal', 'http://0.0.0.0',
      'http://[::1]', 'http://[::ffff:127.0.0.1]', 'http://[fd00::1]', 'http://[fe80::1]', 'http://printer.local', 'http://localhost.', 'https://example.com:8080']) expect(await reason(link), link).toBe('private');
  });
  it('rejects a public name that points somewhere private, even partly', async () => {
    expect(await reason('https://sneaky.com')).toBe('private');
    expect(await reason('https://half.com')).toBe('private');
  });
  it('says when a site does not exist', async () => expect(await reason('https://nope.example')).toBe('not_found'));
  it('knows the edges of the private ranges', () => {
    expect(['172.15.255.255', '172.32.0.0', '100.63.0.1', '8.8.8.8'].map(isPublicAddress)).toEqual([true, true, true, true]);
    expect(['172.31.255.255', '100.64.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', 'words'].map(isPublicAddress)).toEqual([false, false, false, false, false]);
  });
});
