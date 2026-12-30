// Finds out what is really under a point, or what the keyboard is on, so the rules can judge it.
import type { ElementHandle, Frame, Page } from 'playwright';
import type { Target } from '../safety/action-rules.ts';
import type { Point } from './position.ts';

async function find(frame: Frame, point: Point | null): Promise<Target | null> {
  const handle = await frame.evaluateHandle((p) => {
    let el = p ? document.elementFromPoint(p.x, p.y) : document.activeElement;
    while (el?.shadowRoot) { // look inside web components
      const inner: Element | null = p ? el.shadowRoot.elementFromPoint(p.x, p.y) : el.shadowRoot.activeElement;
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }, point);
  const el = handle.asElement() as ElementHandle<Element> | null;
  if (!el) return null;

  const inner = await el.contentFrame(); // payment and login boxes often sit in a frame
  if (inner) {
    const box = point ? await el.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + e.clientLeft, y: r.y + e.clientTop }; }) : null;
    return find(inner, point && box ? { x: point.x - box.x, y: point.y - box.y } : null);
  }
  return el.evaluate((start) => {
    const e = (start.closest('a,button,input,textarea,select,label,summary,[role=button],[role=link],[contenteditable=""],[contenteditable=true]') ?? start) as HTMLElement;
    const label = e.tagName === 'LABEL' ? (e as HTMLLabelElement).control : null;
    const box = (label ?? e) as HTMLInputElement;
    const isBox = ['INPUT', 'TEXTAREA', 'SELECT'].includes(box.tagName);
    const pressable = box.type === 'submit' || box.type === 'button' || box.type === 'reset' || box.type === 'image';
    const send = isBox && box.form ? box.form.querySelector<HTMLElement>('button:not([type=button]):not([type=reset]),input[type=submit],input[type=image]') : null;
    const field = [box.name, box.id, box.getAttribute('autocomplete'), box.getAttribute('placeholder'), box.getAttribute('aria-label'), ...Array.from(box.labels ?? [], (l) => l.innerText)];
    return {
      tag: box.tagName.toLowerCase(),
      type: e.isContentEditable ? 'editable' : (box.type ?? '').toLowerCase(),
      text: isBox ? (pressable ? box.value || box.getAttribute('aria-label') || box.getAttribute('alt') || '' : '') : (e.innerText?.trim() || e.getAttribute('aria-label') || ''),
      textShows: isBox ? pressable && !!box.value : !!e.innerText?.trim(),
      field: isBox && !pressable ? field.filter(Boolean).join(' ') : '',
      isLink: e.tagName === 'A' && e.hasAttribute('href') && !/^(#|javascript:|mailto:|tel:)/i.test(e.getAttribute('href') ?? ''),
      download: e.tagName === 'A' && e.hasAttribute('download'),
      submitText: send ? (send.innerText?.trim() || (send as HTMLInputElement).value || send.getAttribute('aria-label') || 'Submit') : null,
    };
  });
}

export const elementAt = (page: Page, point: Point) => find(page.mainFrame(), point);
export const elementInFocus = (page: Page) => find(page.mainFrame(), null);
