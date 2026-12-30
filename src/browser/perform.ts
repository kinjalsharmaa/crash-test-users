// Checks one action against the rules and, if it is allowed, does it in the browser.
import type { Page } from 'playwright';
import type { Action } from '../ai/types.ts';
import { judgeClick, judgeKey, safeText, type Verdict } from '../safety/action-rules.ts';
import type { Tester } from '../testers/types.ts';
import { elementAt, elementInFocus } from './inspect.ts';
import { gridToScreen, type Point } from './position.ts';

export type Done = { verdict: Verdict; did: string; didAsSeen?: string; point: Point | null }; // didAsSeen: without hidden labels
const allow: Verdict = { kind: 'allow' };
const nice = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 40);

export async function perform(page: Page, action: Action, tester: Tester, maxTypedLetters: number): Promise<Done> {
  const screen = page.viewportSize() ?? tester.screen;
  const point = 'x' in action ? gridToScreen(action, screen) : null;
  if (point && !tester.mouse) return { verdict: { kind: 'refuse', why: `${tester.name} only uses a keyboard.` }, did: `${action.name} (not possible)`, point };

  switch (action.name) {
    case 'click': case 'double_click': {
      const target = await elementAt(page, point!);
      const verdict = judgeClick(target);
      const label = nice(target?.text || target?.field || '');
      const did = `${action.name === 'click' ? 'clicked' : 'double-clicked'} ${label ? `"${label}"` : `at ${point!.x}, ${point!.y}`}`;
      if (verdict.kind === 'allow') await page.mouse.click(point!.x, point!.y, { clickCount: action.name === 'click' ? 1 : 2 });
      const didAsSeen = target?.textShows ? did : `clicked at ${Math.round(action.x)}, ${Math.round(action.y)} on the 1000 grid`;
      return { verdict, did, didAsSeen, point };
    }
    case 'move':
      await page.mouse.move(point!.x, point!.y);
      return { verdict: allow, did: `moved the pointer to ${point!.x}, ${point!.y}`, point };
    case 'scroll': {
      await page.mouse.move(point!.x, point!.y);
      const far = action.magnitude_in_pixels, d = action.direction;
      await page.mouse.wheel(d === 'left' ? -far : d === 'right' ? far : 0, d === 'up' ? -far : d === 'down' ? far : 0);
      return { verdict: allow, did: `scrolled ${d}`, point };
    }
    case 'type': {
      const target = await elementInFocus(page);
      const { verdict, text } = safeText(target, action.text, maxTypedLetters);
      if (verdict.kind !== 'allow') return { verdict, did: 'tried to type', point };
      await page.keyboard.insertText(text);
      if (!action.press_enter) return { verdict, did: `typed "${nice(text)}"`, point };
      const enter = judgeKey('Enter', target);
      if (enter.kind === 'allow') await page.keyboard.press('Enter');
      return { verdict: enter, did: `typed "${nice(text)}" and pressed Enter`, point };
    }
    case 'press_key': {
      const key = keyName(action.key);
      const verdict = judgeKey(key, await elementInFocus(page));
      if (verdict.kind === 'allow') await page.keyboard.press(key);
      return { verdict, did: `pressed ${key}`, point };
    }
    case 'wait':
      await page.waitForTimeout(action.seconds * 1000);
      return { verdict: allow, did: 'waited', point };
    case 'go_back':
      await page.goBack({ waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => null);
      return { verdict: allow, did: 'went back', point };
    case 'take_screenshot':
      return { verdict: allow, did: 'looked again', point };
  }
}

const names = ['Enter', 'Space', 'Tab', 'Shift+Tab', 'Escape', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'];
const other: Record<string, string> = { return: 'Enter', esc: 'Escape', ' ': 'Space', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', page_up: 'PageUp', page_down: 'PageDown' };
export function keyName(key: string): string {
  const k = key.toLowerCase();
  return other[k] ?? names.find((n) => n.toLowerCase() === k) ?? key;
}
