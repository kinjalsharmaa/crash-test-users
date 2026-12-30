// Runs axe-core, a free automatic accessibility checker, on the first page of a website.
// It is a separate check: it is not a tester, and it only finds what a machine can find.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { limits } from '../config/limits.ts';
import { openGate } from '../safety/gate.ts';
import { checkLink } from '../safety/link-checker.ts';
import type { Tester } from '../testers/types.ts';
import { openBrowser } from './browser.ts';
import { openSite } from './open-site.ts';

export type AccessCheck = { rule: string; help: string; help_url: string; impact: string; places: number; example: string };
type Violation = { id: string; help: string; helpUrl: string; impact: string | null; nodes: { html: string }[] };
const order = ['critical', 'serious', 'moderate', 'minor'];

/** Returns null when the page could not be checked. */
export async function checkAccess(o: { link: string; allowLocal?: string; screen: Tester; headless: boolean }): Promise<AccessCheck[] | null> {
  let link = o.link;
  if (!o.allowLocal || new URL(link).host !== o.allowLocal) {
    const checked = await checkLink(link);
    if (!checked.ok) return null;
    link = checked.url;
  }
  const gate = await openGate({ allowLocal: o.allowLocal });
  let browser: Awaited<ReturnType<typeof openBrowser>> | undefined, timer: NodeJS.Timeout | undefined;
  try {
    browser = await openBrowser(o.screen, gate.url, o.headless);
    const page = browser.page();
    if (await openSite(page, link, limits.pageLoadMs)) return null;
    await page.waitForTimeout(limits.settleMs);
    await browser.quiet(limits.pageQuietMs);
    await page.evaluate(await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'));
    const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), 20_000); });
    const found = await Promise.race([late, page.evaluate(async () => (await (window as unknown as { axe: { run: (o: object) => Promise<{ violations: Violation[] }> } }).axe.run({ resultTypes: ['violations'] })).violations)]);
    return found && found.slice(0, 50).map((v) => ({
      rule: v.id.slice(0, 80), help: v.help.slice(0, 200), help_url: /^https:\/\/dequeuniversity\.com\//.test(v.helpUrl) ? v.helpUrl : 'https://dequeuniversity.com/rules/axe/',
      impact: order.includes(v.impact ?? '') ? v.impact! : 'minor', places: v.nodes.length, example: (v.nodes[0]?.html ?? '').slice(0, 300),
    })).sort((a, b) => order.indexOf(a.impact) - order.indexOf(b.impact));
  } catch { return null; } finally {
    clearTimeout(timer);
    await browser?.close().catch(() => {});
    await gate.close();
  }
}
