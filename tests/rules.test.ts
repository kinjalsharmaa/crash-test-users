import { describe, expect, it } from 'vitest';
import { judgeClick, judgeKey, safeText, type Target } from '../src/safety/action-rules.ts';
import { gridToScreen } from '../src/browser/position.ts';
import { sameAction, whyStuck, type StuckStep } from '../src/run/stuck.ts';
import { keepProven } from '../src/run/proof.ts';
import { limits } from '../src/config/limits.ts';
import { readReply } from '../src/ai/gemini.ts';
import { markAgainstAnswers } from '../practice-site/answers.ts';

const target = (t: Partial<Target>): Target => ({ tag: 'button', type: 'button', text: '', field: '', textShows: true, isLink: false, download: false, submitText: null, ...t });
const click = (t: Partial<Target>) => judgeClick(target(t)).kind;

describe('blocked actions', () => {
  it('stops before the final step', () => {
    for (const text of ['Pay £20.50', 'Buy now', 'Place your order', 'Place order', 'Submit', 'Send message', 'Confirm booking', 'Subscribe', 'Post comment', 'Complete purchase']) expect(click({ text }), text).toBe('final_step');
    expect(click({ tag: 'input', field: 'cardnumber cc-number' })).toBe('final_step');
  });
  it('never signs in or creates an account', () => {
    for (const text of ['Sign in', 'Log in', 'Create account', 'Register', 'Continue with Google']) expect(click({ text }), text).toBe('login_needed');
    expect(click({ tag: 'input', type: 'password' })).toBe('login_needed');
  });
  it('never uploads, downloads or deletes', () => {
    for (const text of ['Delete', 'Upload photo', 'Download PDF']) expect(click({ text }), text).toBe('refuse');
    expect(click({ tag: 'input', type: 'file' })).toBe('refuse');
    expect(click({ tag: 'a', isLink: true, download: true, text: 'Menu' })).toBe('refuse');
  });
  it('allows ordinary steps', () => {
    for (const text of ['Continue', 'Add to basket', 'Search', '20:45', 'Payment options', 'Orders', 'Postcode finder']) expect(click({ text }), text).toBe('allow');
    expect(click({ tag: 'a', isLink: true, text: 'Buy tickets' })).toBe('allow'); // only opens a page
    expect(judgeClick(null).kind).toBe('allow');
  });
  it('judges Enter by the button it would press', () => {
    const box = (submitText: string | null) => target({ tag: 'input', type: 'text', submitText });
    expect(judgeKey('Enter', box('Send')).kind).toBe('final_step');
    expect(judgeKey('Enter', box('Search')).kind).toBe('allow');
    expect(judgeKey('Tab', box('Send')).kind).toBe('allow');
    expect(judgeKey('Control+A', null).kind).toBe('refuse');
  });
  it('swaps personal details for fake ones', () => {
    const type = (field: string, text: string) => safeText(target({ tag: 'input', type: 'text', field }), text, 120);
    expect(type('email', 'real@person.com').text).toBe('test@example.com');
    expect(type('notes', 'write to real@person.com').text).toBe('test@example.com');
    expect(type('first name', 'Lena').text).toBe('Test Person');
    expect(type('notes', '4111 1111 1111 1111').text).toBe('000');
    expect(type('search', 'night ferry').text).toBe('night ferry');
    expect(safeText(target({ tag: 'input', type: 'password' }), 'x', 120).verdict.kind).toBe('login_needed');
    expect(safeText(null, 'x', 120).verdict.kind).toBe('refuse');
  });
});

describe('positions', () => {
  it('converts the 1000 grid to real pixels, on wide and tall screens', () => {
    expect(gridToScreen({ x: 500, y: 500 }, { width: 1280, height: 720 })).toEqual({ x: 640, y: 360 });
    expect(gridToScreen({ x: 250, y: 100 }, { width: 390, height: 844 })).toEqual({ x: 98, y: 84 });
  });
  it('never leaves the screen', () => {
    expect(gridToScreen({ x: 0, y: 0 }, { width: 1280, height: 720 })).toEqual({ x: 0, y: 0 });
    expect(gridToScreen({ x: 1000, y: 1000 }, { width: 1280, height: 720 })).toEqual({ x: 1279, y: 719 });
  });
});

describe('stuck rules', () => {
  const step = (x: number, pageChanged = false, mood: StuckStep['mood'] = 'calm'): StuckStep => ({ action: { name: 'click', x, y: 10 }, mood, pageChanged });
  it('same action three times with no change', () => {
    expect(whyStuck([step(10), step(12)], limits)).toBeNull();
    expect(whyStuck([step(10), step(12), step(9)], limits)).toMatch(/same thing 3 times/);
    expect(whyStuck([step(10), step(12, true), step(9)], limits)).toBeNull();
    expect(whyStuck([step(10), step(400), step(9)], limits)).toBeNull();
  });
  it('six different things with no change', () => expect(whyStuck([10, 100, 200, 300, 400, 500].map((x) => step(x)), limits)).toMatch(/6 things/));
  it('says stuck three times in a row', () => {
    expect(whyStuck([1, 2, 3].map((x) => step(x * 100, true, 'stuck')), limits)).toMatch(/Felt stuck/);
    expect(whyStuck([step(1, true, 'stuck'), step(200, true), step(400, true, 'stuck')], limits)).toBeNull();
  });
  it('typing different words is not the same action', () => expect(sameAction({ name: 'type', text: 'a', press_enter: false }, { name: 'type', text: 'b', press_enter: false })).toBe(false));
});

describe('reading Gemini', () => {
  const think = { type: 'function_call', name: 'think_aloud', arguments: { thought: 'Hm.', mood: 'unsure', finished: false } };
  const act = (name: string, args: object) => ({ type: 'function_call', name, arguments: { ...args } as Record<string, unknown> });
  it('joins the thought and the action', () => expect(readReply([think, act('click', { x: 5, y: 6, intent: 'x' })])).toMatchObject({ mood: 'unsure', action: { name: 'click', x: 5, y: 6 }, needsPerson: null }));
  it('treats a request for confirmation as a stop', () => {
    expect(readReply([think, act('click', { x: 5, y: 6, safety_decision: { decision: 'require_confirmation', explanation: 'Pays' } })])).toMatchObject({ action: null, needsPerson: 'Pays' });
    expect(readReply([think, act('click', { x: 5, y: 6, safety_decision: { decision: 'something_new' } })])).toMatchObject({ action: null, needsPerson: 'No reason given.' });
  });
  it('rejects missing thoughts, unknown actions and impossible positions', () => {
    expect(readReply([act('click', { x: 5, y: 6 })])).toMatch(/think_aloud/);
    expect(readReply([think])).toMatch(/no action/);
    expect(readReply([think, act('navigate', { url: 'https://evil.example' })])).toMatch(/not valid/);
    expect(readReply([think, act('click', { x: 5000, y: 6 })])).toMatch(/not valid/);
  });
});

describe('the problem list', () => {
  const p = (title: string, steps: number[], seriousness: 'serious' | 'small' = 'small') => ({ title, why: 'x', seriousness, steps });
  it('drops problems with no saved step, worst first', () => expect(keepProven([p('a', [1, 1, 99]), p('b', [99]), p('c', [2], 'serious')], [1, 2])).toMatchObject([{ title: 'c', steps: [2] }, { title: 'a', steps: [1] }]));
  it('marks answers fairly', () => {
    const found = (title: string, why = '') => markAgainstAnswers([{ title, why }]).filter((m) => m.foundBy).map((m) => m.planted.id);
    expect(found('Selected seats give no feedback')).toEqual(['seat']);
    expect(found('Continue button looks disabled')).toEqual(['continue']);
    expect(found("'Concession' is a confusing word")).toEqual(['concession']);
    expect(found('The page is slow', 'It took long.')).toEqual([]);
    expect(found('Seats are small', 'I had to look closely.')).toEqual([]);
  });
});
