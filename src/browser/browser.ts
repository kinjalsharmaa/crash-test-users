// The only file that starts a browser. Later, Browserbase can be added here.
import { chromium, type Page } from 'playwright';
import type { Tester } from '../testers/types.ts';

export type TesterBrowser = { page: () => Page; close: () => Promise<void> };

export async function openBrowser(tester: Tester, gateUrl: string, headless: boolean): Promise<TesterBrowser> {
  const browser = await chromium.launch({
    headless,
    proxy: { server: gateUrl, bypass: '<-loopback>' }, // even localhost must go through the gate
    args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'], // no way around the gate
  });
  const { width, height, touch, textScale } = tester.screen;
  const context = await browser.newContext({
    viewport: { width: Math.round(width / textScale), height: Math.round(height / textScale) }, deviceScaleFactor: textScale,
    hasTouch: touch, isMobile: touch, acceptDownloads: false, serviceWorkers: 'block', locale: 'en-GB', permissions: [],
  });
  let current: Page;
  context.on('page', (page) => { // follow the tester into a new tab
    current = page;
    page.on('dialog', (d) => void d.dismiss().catch(() => {}));
    page.on('filechooser', () => {}); // listening stops the upload window from opening
    page.on('close', () => { current = context.pages().at(-1) ?? page; });
  });
  current = await context.newPage();
  return { page: () => current, close: () => browser.close() };
}
