// Checks what we send to Gemini and how we read its answers, using a pretend Gemini on this laptop.
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createGemini } from '../src/ai/gemini.ts';
import { isOwnPracticePage } from '../src/run/run-tester.ts';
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
beforeAll(async () => { await new Promise<void>((d) => server.listen(0, '127.0.0.1', d)); ai = createGemini('test-key', 'gemini-3.8-flash', { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, timeoutMs: 1000 }); });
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
  await expect(ai.nextStep(question)).rejects.toThrow(/Today's Gemini allowance/);
  replies = [[503, { error: { code: 'service_unavailable', message: 'high demand' } }]];
  await expect(ai.nextStep(question)).rejects.toThrow(/too busy/);
});
it('gives up quickly when Gemini never answers, and asks only once', async () => {
  replies = [];
  await expect(ai.nextStep(question)).rejects.toThrow(/didn't answer within 1 seconds/);
  expect(asked.length).toBe(1);
});
it('keeps the trick-page check on everywhere except our own practice page', async () => {
  replies = [[200, answer(think, click)]];
  await ai.nextStep(question);
  await ai.nextStep({ ...question, ownPracticePage: true });
  expect(asked.map((a) => a.tools[0].enable_prompt_injection_detection)).toEqual([true, false]);
  const local = '127.0.0.1:4100';
  expect([`http://${local}/`, `http://${local}/#`].map((u) => isOwnPracticePage(u, local))).toEqual([true, true]);
  expect([`http://${local}/trick`, 'https://example.com/', `https://example.com/?http://${local}/`, 'http://127.0.0.1:4200/'].map((u) => isOwnPracticePage(u, local))).toEqual([false, false, false, false]);
  expect(isOwnPracticePage(`http://${local}/`, undefined)).toBe(false);
});
