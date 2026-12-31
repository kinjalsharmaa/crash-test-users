// The only file that starts a browser.
import { chromium, type Page, type Request } from 'playwright';
import type { Tester } from '../testers/types.ts';

// The browser opens strangers' websites, so it never gets our keys
const noKeys = Object.fromEntries(Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && !/KEY|SECRET|TOKEN|PASSWORD|SUPABASE|RAILWAY/i.test(e[0])));

export type TesterBrowser = { page: () => Page; quiet: (maxMs: number) => Promise<void>; close: () => Promise<void> };

export async function openBrowser(tester: Tester, gateUrl: string, headless: boolean): Promise<TesterBrowser> {
  const browser = await chromium.launch({
    headless, env: noKeys,
    proxy: { server: gateUrl, bypass: '<-loopback>' }, // even localhost must go through the gate
    args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'], // no way around the gate
  });
  const { width, height, touch, textScale } = tester.screen;
  const context = await browser.newContext({
    viewport: { width: Math.round(width / textScale), height: Math.round(height / textScale) }, deviceScaleFactor: textScale,
    hasTouch: touch, isMobile: touch, acceptDownloads: false, serviceWorkers: 'block', locale: 'en-GB', permissions: [],
  });
  // Remember what is still loading, so nobody judges a half-loaded page
  const loading = new Map<Request, number>();
  let lastChange = Date.now();
  const loaded = (r: Request) => { if (loading.delete(r)) lastChange = Date.now(); };
  context.on('request', (r) => { if (!/^(eventsource|websocket|media|ping)$/.test(r.resourceType())) { loading.set(r, Date.now()); lastChange = Date.now(); } });
  context.on('requestfinished', loaded); context.on('requestfailed', loaded);
  /** Waits until the page has stopped loading things. Requests that never end are ignored after maxMs. */
  const quiet = async (maxMs: number) => {
    for (const from = Date.now(); Date.now() - from < maxMs; await new Promise((done) => setTimeout(done, 50))) {
      const busy = [...loading.values()].some((since) => Date.now() - since < maxMs);
      if (!busy && Date.now() - lastChange > 250) return;
    }
  };
  let current: Page;
  context.on('page', (page) => { // follow the tester into a new tab
    current = page;
    page.on('dialog', (d) => void d.dismiss().catch(() => {}));
    page.on('filechooser', () => {}); // listening stops the upload window from opening
    page.on('close', () => { current = context.pages().at(-1) ?? page; });
  });
  current = await context.newPage();
  return { page: () => current, quiet, close: () => browser.close() };
}
