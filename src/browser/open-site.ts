// Opens the website, and explains in plain words when it can't be tested.
import type { Page, Response } from 'playwright';

export type SiteProblem = 'blocked_link' | 'no_robots' | 'login_needed' | 'too_slow' | 'not_found' | 'unsupported';
export const siteMessages: Record<SiteProblem, string> = {
  blocked_link: 'This link leads to a private address, so testers can’t visit it.',
  no_robots: "This website doesn't allow automated visitors.",
  login_needed: 'This page needs a login, and testers never sign in.',
  too_slow: 'This website took too long to open.',
  not_found: 'That page could not be found.',
  unsupported: 'This page isn’t one that testers can use.',
};

export async function openSite(page: Page, url: string, timeout: number): Promise<SiteProblem | null> {
  let reply: Response | null;
  try {
    reply = await page.goto(url, { timeout, waitUntil: 'domcontentloaded' });
  } catch (error) {
    const text = String(error);
    if (/ERR_TUNNEL_CONNECTION_FAILED/.test(text)) return 'blocked_link';
    if (/Timeout|TIMED_OUT/i.test(text)) return 'too_slow';
    if (/NAME_NOT_RESOLVED|CONNECTION_(REFUSED|CLOSED|RESET)|EMPTY_RESPONSE|PROXY/.test(text)) return 'not_found';
    return 'unsupported'; // a download, for example
  }
  if (reply?.headers()['x-gate'] === 'blocked') return 'blocked_link';
  const status = reply?.status() ?? 200;
  if (status === 401) return 'login_needed';
  if (status === 404 || status === 410) return 'not_found';
  if (status === 403 || status === 429) return 'no_robots';
  if (!/html/.test(reply?.headers()['content-type'] ?? 'text/html')) return 'unsupported';
  if (status >= 500) return (await hasRobotCheck(page)) ? 'no_robots' : 'not_found';
  return null;
}

/** True when the page is asking "are you human?". We stop there and never try to get past it. */
export async function hasRobotCheck(page: Page): Promise<boolean> {
  if (/^(just a moment|attention required|access denied|are you a robot|verify you are human)/i.test(await page.title().catch(() => ''))) return true;
  for (const frame of page.frames()) {
    if (!/recaptcha\/(api2|enterprise)\/(bframe|anchor.*size=normal)|hcaptcha\.com.*(challenge|checkbox)|challenges\.cloudflare\.com/.test(frame.url())) continue;
    const box = await frame.frameElement().then((e) => e.boundingBox()).catch(() => null);
    if (box && box.width > 150 && box.height > 50 && box.y > -box.height) return true;
  }
  return false;
}

/** True when the address itself is a login page with a password box showing. */
export async function isLoginPage(page: Page): Promise<boolean> {
  return /log-?in|sign-?in|\/auth/i.test(page.url()) && (await page.locator('input[type=password]:visible').count().catch(() => 0)) > 0;
}
