// Checks what we send to Gemini and how we read its answers, using a pretend Gemini on this laptop.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createGemini } from '../src/ai/gemini.ts';
import { aarav } from '../src/testers/aarav.ts';
import { lena } from '../src/testers/lena.ts';

let replies: [number, object][] = [], asked: Record<string, any>[] = [];
const server = createServer(async (req, res) => {
  let body = ''; for await (const part of req) body += part;
  asked.push(JSON.parse(body));
  if (!replies.length) return; // a Gemini that never answers
  const [status, reply] = replies.length > 1 ? replies.shift()! : replies[0]!;
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
});
let ai: ReturnType<typeof createGemini>;
beforeAll(async () => { await new Promise<void>((d) => server.listen(0, '127.0.0.1', d)); ai = createGemini('test-key', 'gemini-3.8-flash', { backups: [], baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, timeoutMs: 1000 }); });
beforeEach(() => { asked = []; });
afterAll(() => { server.close(); });

const answer = (...steps: object[]) => ({ id: 'i', status: 'completed', steps, usage: { total_input_tokens: 1000, total_output_tokens: 50, total_thought_tokens: 10 } });
const think = { type: 'function_call', id: '1', name: 'think_aloud', arguments: { thought: 'A calendar.', mood: 'calm', finished: false } };
const click = { type: 'function_call', id: '2', name: 'click', arguments: { x: 476, y: 261, intent: 'pick' } };
const question = { task: 'Book', tester: lena, screenshot: Buffer.from('png'), past: [], pageUrl: 'http://x/' };

it('sends the picture and the tools, and keeps nothing at Google', async () => {
  replies = [[200, answer(think, click)]];
  expect(await ai.nextStep(question)).toEqual({ thought: 'A calendar.', mood: 'calm', finished: false, action: { name: 'click', x: 476, y: 261 }, needsPerson: null, usage: { inputTokens: 1000, outputTokens: 60 } });
  expect(asked[0]).toMatchObject({ model: 'gemini-3.8-flash', store: false, tools: [{ type: 'computer_use', environment: 'browser' }, { name: 'think_aloud' }] });
  expect(asked[0]!.input[1]).toEqual({ type: 'image', data: Buffer.from('png').toString('base64'), mime_type: 'image/png' });
});
it('keeps half an answer and asks only for the other half', async () => {
  replies = [[200, answer(think)], [200, answer(click)]];
  expect(await ai.nextStep(question)).toMatchObject({ thought: 'A calendar.', action: { name: 'click', x: 476 }, usage: { inputTokens: 2000, outputTokens: 120 } });
  expect(asked[1]!.tools.map((t: { type: string }) => t.type)).toEqual(['computer_use']);
  asked = []; replies = [[200, answer(click)], [200, answer(think)]];
  expect(await ai.nextStep(question)).toMatchObject({ thought: 'A calendar.', action: { name: 'click' } });
  expect(asked[1]!.tools.map((t: { type: string }) => t.type)).toEqual(['function']);
});
it('still stops for a person when the action came first', async () => {
  replies = [[200, answer({ ...click, arguments: { ...click.arguments, safety_decision: { decision: 'require_confirmation', explanation: 'Pays' } } })], [200, answer(think)]];
  expect(await ai.nextStep(question)).toMatchObject({ action: null, needsPerson: 'Pays' });
});
it('gives up after three bad answers, and counts the cost of all of them', async () => {
  replies = [[200, answer()]];
  await expect(ai.nextStep(question)).rejects.toMatchObject({ usage: { inputTokens: 3000, outputTokens: 180 } });
});
it('reads the problem list', async () => {
  const list = { problems: [{ title: 'Pale button', why: 'Hard to see.', seriousness: 'serious', steps: [7] }] };
  replies = [[200, answer({ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(list) }] })]];
  expect((await ai.findProblems({ task: 'Book', tester: lena, steps: [], screenshots: [], ending: 'x' })).problems).toEqual(list.problems);
});
it('explains a bad key and a used-up limit in plain words', async () => {
  replies = [[401, { error: { code: 401, message: 'bad key' } }]];
  await expect(ai.nextStep(question)).rejects.toThrow(/didn't accept the key/);
  replies = [[429, { error: { code: 429, message: 'quota' } }]];
  await expect(ai.nextStep(question)).rejects.toThrow(/usage limit/);
  replies = [[429, { error: { message: 'Rate limit exceeded (limit: 20 requests per day on Free Tier).' } }]];
  await expect(ai.nextStep(question)).rejects.toMatchObject({ usedUp: true, message: "Today's Gemini allowance is used up. Try again tomorrow." });
  replies = [[429, { error: { message: 'Rate limit exceeded (limit: 20 requests per day on Free Tier). Please retry in 15h20m28s or upgrade.' } }]];
  await expect(ai.nextStep(question)).rejects.toMatchObject({ usedUp: true, message: "Today's Gemini allowance is used up. Try again in about 16 hours." });
  replies = [[503, { error: { code: 'service_unavailable', message: 'high demand' } }]];
  await expect(ai.nextStep(question)).rejects.toThrow(/too busy/);
});
it('gives up quickly when Gemini never answers, and asks only once', async () => {
  replies = [];
  await expect(ai.nextStep(question)).rejects.toThrow(/didn't answer within 1 seconds/);
  expect(asked.length).toBe(1);
});
it('gives a keyboard-only tester keys and no mouse', async () => {
  replies = [[200, answer(think, { type: 'function_call', id: '2', name: 'press_keys', arguments: { key: 'Tab', times: 5 } })]];
  expect(await ai.nextStep({ ...question, tester: aarav })).toMatchObject({ action: { name: 'press_key', key: 'Tab', times: 5 } });
  expect(asked[0]!.tools.map((t: { name?: string; type: string }) => t.name ?? t.type)).toEqual(['computer_use', 'press_keys', 'think_aloud']);
  expect(asked[0]!.tools[0].excluded_predefined_functions).toEqual(expect.arrayContaining(['click', 'scroll', 'press_key']));
  expect(asked[0]!.system_instruction).toContain('You only have a keyboard');
});
it('asks once for the whole report, and refuses an answer in the wrong shape', async () => {
  const group = { problems: [1], title: 'Seats look free', why: 'w', fix: 'f', before: '<p>a</p>', after: '<p>b</p>', guidelines: ['1.4.1'] };
  const q = { task: 'Book', problems: [{ number: 1, tester: 'Lena', title: 'Seats', why: 'same', seriousness: 'serious' as const }], screenshots: [{ number: 1, png: Buffer.from('png') }] };
  const says = (text: string) => ({ ...answer(), output_text: text, steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] });
  replies = [[200, says(JSON.stringify({ groups: [group] }))]];
  expect((await ai.writeReport(q)).groups).toEqual([group]);
  expect(asked).toHaveLength(1);
  expect(JSON.stringify(asked[0])).not.toContain('earlier test of the same website');
  replies = [[200, says(JSON.stringify({ groups: [{ ...group, same_as: 1 }] }))]]; asked.length = 0;
  expect((await ai.writeReport({ ...q, earlier: [{ number: 1, title: 'Seats stay grey', why: 'x' }] })).groups[0]!.same_as).toBe(1);
  expect(JSON.stringify(asked[0]!.input)).toContain('1. Seats stay grey. x');
  replies = [[200, says(JSON.stringify({ groups: [{ ...group, guidelines: ['9.9.9'] }] }))]];
  await expect(ai.writeReport(q)).rejects.toThrow(/shape/);
});

const withBackups = () => createGemini('test-key', 'main', { backups: ['second', 'third'], baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
const busy: [number, object] = [503, { error: { code: 503, message: 'high demand' } }], gone: [number, object] = [429, { error: { message: 'limit: 20 requests per day' } }];
it('asks another model when one is busy or used up, stays with it, and says which one answered', async () => {
  const a = withBackups(); replies = [busy, gone, [200, answer(think, click)]];
  expect(a.name).toBe('main');
  await a.nextStep(question); await a.nextStep(question);
  expect(asked.map((q) => q.model)).toEqual(['main', 'second', 'third', 'third']);
  expect(a.name).toBe('third');
});
it('asks each model once, then lets the tester take a break before the next round', async () => {
  const a = withBackups(); replies = [busy];
  await expect(a.nextStep(question)).rejects.toMatchObject({ temporary: true });
  expect(asked.map((q) => q.model)).toEqual(['main', 'second', 'third']);
  await expect(a.nextStep(question)).rejects.toThrow(/too busy/);
  expect(asked).toHaveLength(6);
});
it('says the day is over only when every model is used up, and never asks another model about a bad key', async () => {
  const a = withBackups(); replies = [gone];
  await expect(a.nextStep(question)).rejects.toMatchObject({ usedUp: true });
  asked = []; replies = [[401, { error: { message: 'bad key' } }]];
  await expect(withBackups().nextStep(question)).rejects.toThrow(/didn't accept the key/);
  expect(asked).toHaveLength(1);
});
it('keeps trying while one model is only busy', async () => {
  replies = [busy, gone, gone];
  await expect(withBackups().nextStep(question)).rejects.toMatchObject({ temporary: true, usedUp: false });
});
