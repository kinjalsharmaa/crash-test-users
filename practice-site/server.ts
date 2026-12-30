// A tiny web server for the practice site. It only listens on this laptop.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';

const pages: Record<string, string> = { '/': 'index.html', '/trick': 'trick.html' };

export async function startPracticeSite(port = 0) {
  const posts: string[] = []; // lets tests prove that nothing was ever sent
  const server = createServer(async (req, res) => {
    if (req.method !== 'GET') posts.push(req.url ?? '');
    const file = req.method === 'GET' ? pages[req.url ?? ''] : undefined;
    if (!file) return void res.writeHead(404).end('Not found');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(await readFile(new URL(file, import.meta.url)));
  });
  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    host, url: `http://${host}/`, posts,
    close: () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const site = await startPracticeSite(4100);
  console.log(`Practice site: ${site.url}  (Ctrl+C to stop)`);
}
