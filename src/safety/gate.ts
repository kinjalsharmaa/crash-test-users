// The gate: a small proxy that ALL of the browser's traffic goes through.
// Checking only the first link is not enough, because a page can redirect or load
// things from a private address. Here every connection is checked, then made to
// the exact address we checked, so a site can't swap its address in between.
import { createServer, request as httpRequest } from 'node:http';
import { connect, type AddressInfo, type Socket } from 'node:net';
import { publicAddresses, type Resolve } from './link-checker.ts';

export type Gate = { url: string; blocked: string[]; close: () => Promise<void> };

/** allowLocal is one exact "127.0.0.1:port", used only for our own practice site. */
export async function openGate(options: { allowLocal?: string; resolve?: Resolve } = {}): Promise<Gate> {
  const blocked: string[] = [];
  const sockets = new Set<Socket>();

  async function safeAddress(host: string, port: number): Promise<string | null> {
    if (options.allowLocal && `${host}:${port}` === options.allowLocal) return host;
    const found = port === 80 || port === 443 ? await publicAddresses(host, options.resolve).catch(() => undefined) : null;
    if (found === null) blocked.push(host); // undefined means "no such website", which is not a blocked one
    return found?.[0] ?? null;
  }

  // Plain http:// requests
  const server = createServer(async (req, res) => {
    let url: URL;
    try { url = new URL(req.url ?? ''); } catch { return void res.writeHead(400).end(); }
    const port = Number(url.port || 80);
    const address = url.protocol === 'http:' ? await safeAddress(url.hostname, port) : null;
    if (!address) return void res.writeHead(403, { 'x-gate': 'blocked' }).end('Blocked');
    const headers: Record<string, string | string[] | undefined> = { ...req.headers, host: url.host };
    delete headers['proxy-connection'];
    const out = httpRequest({ host: address, port, method: req.method, path: url.pathname + url.search, headers }, (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(res);
    });
    out.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
    res.on('close', () => out.destroy());
    req.pipe(out);
  });

  // https:// and web sockets ask for a tunnel first
  server.on('connect', async (req, client: Socket, head) => {
    client.on('error', () => client.destroy());
    const target = /^(.*):(\d+)$/.exec(req.url ?? '');
    const address = target ? await safeAddress(target[1]!.replace(/^\[|\]$/g, ''), Number(target[2])) : null;
    if (!target || !address) return void client.end('HTTP/1.1 403 Forbidden\r\nx-gate: blocked\r\n\r\n');
    const out = connect(Number(target[2]), address, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      out.write(head);
      out.pipe(client).pipe(out);
    });
    sockets.add(out);
    out.on('error', () => client.destroy()).on('close', () => { sockets.delete(out); client.destroy(); });
    client.on('close', () => out.destroy());
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });

  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, blocked,
    close: () => new Promise((done) => { server.close(() => done()); sockets.forEach((s) => s.destroy()); }),
  };
}
