// Decides whether a link is safe to open. Nothing private or internal gets through.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

export type LinkProblem = 'not_a_link' | 'not_http' | 'private' | 'not_found';
export type LinkResult = { ok: true; url: string } | { ok: false; reason: LinkProblem; message: string };

const messages: Record<LinkProblem, string> = {
  not_a_link: "That doesn't look like a website link.",
  not_http: 'Only http and https links work.',
  private: 'That address is private, so testers can’t visit it.',
  not_found: 'That website could not be found.',
};
const no = (reason: LinkProblem): LinkResult => ({ ok: false, reason, message: messages[reason] });

// IPv4 ranges that are not the public internet. 169.254.x.x includes cloud metadata.
const privateV4 = new BlockList();
for (const [range, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) privateV4.addSubnet(range, bits, 'ipv4');
privateV4.addAddress('168.63.129.16'); // Azure's internal address

// IPv6 is the other way round: only 2000::/3 is public, minus a few special parts.
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
const specialV6 = new BlockList();
for (const [range, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) specialV6.addSubnet(range, bits, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) return !privateV4.check(ip, 'ipv4');
  if (isIP(ip) === 6) return publicV6.check(ip, 'ipv6') && !specialV6.check(ip, 'ipv6');
  return false;
}

export type Resolve = (host: string) => Promise<string[]>;
export const resolveWithDns: Resolve = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

/** Finds the addresses behind a host name. Returns null if even one of them is private. */
export async function publicAddresses(host: string, resolve: Resolve = resolveWithDns): Promise<string[] | null> {
  const name = host.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (name === 'localhost' || /\.(localhost|local|internal|lan|home\.arpa)$/.test(name)) return null;
  const all = isIP(name) ? [name] : await resolve(name);
  return all.length > 0 && all.every(isPublicAddress) ? all : null;
}

export async function checkLink(text: string, resolve?: Resolve): Promise<LinkResult> {
  let url: URL;
  try {
    const trimmed = text.trim();
    url = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch { return no('not_a_link'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return no('not_http');
  if (url.username || url.password) return no('not_a_link');
  if (url.port) return no('private'); // odd ports are usually internal tools
  try {
    return (await publicAddresses(url.hostname, resolve)) ? { ok: true, url: url.href } : no('private');
  } catch { return no('not_found'); }
}
