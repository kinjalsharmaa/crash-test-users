// npm run tester -- --url <link> --task "<task>"
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { markAgainstAnswers } from '../../practice-site/answers.ts';
import { fakeProblems, fakeScripts } from '../../practice-site/fake-script.ts';
import { startPracticeSite } from '../../practice-site/server.ts';
import { createFakeAI } from '../ai/fake.ts';
import { createGemini } from '../ai/gemini.ts';
import { limits } from '../config/limits.ts';
import { runTester } from '../run/run-tester.ts';
import { checkLink } from '../safety/link-checker.ts';
import { testers } from '../testers/index.ts';

const quit = (message: string): never => { console.error(`\n${message}\n`); process.exit(1); };
const { values: v } = parseArgs({ options: {
  url: { type: 'string' }, task: { type: 'string' }, tester: { type: 'string', default: 'lena' },
  practice: { type: 'boolean', default: false }, fake: { type: 'boolean', default: false }, headless: { type: 'boolean', default: false },
  'i-have-permission': { type: 'boolean', default: false },
} });

const tester = testers[v.tester] ?? quit(`There is no tester called "${v.tester}". Try: ${Object.keys(testers).join(', ')}.`);
if (v.fake && !v.practice) quit('--fake only works with the practice site.');
const task = (v.task ?? (v.practice ? 'Book two tickets for Friday 8 January, in the evening' : '')).trim();
if (!v.practice && !v.url) quit('Add a link: npm run tester -- --url <link> --task "<task>"');
if (!task || task.length > 200) quit('Add a task of up to 200 letters: --task "<task>"');

if (!v.practice) {
  const link = await checkLink(v.url!);
  if (!link.ok) quit(link.message);
  if (!v['i-have-permission']) {
    if (!process.stdin.isTTY) quit('Only test sites you own or have permission to test. If you do, add --i-have-permission.');
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question(`Do you own ${new URL(link.ok ? link.url : '').host}, or have permission to test it? (yes/no) `);
    ask.close();
    if (!/^y(es)?$/i.test(answer.trim())) quit('Stopped. Only test sites you own or have permission to test.');
  }
}

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const key = process.env.GEMINI_API_KEY?.trim();
if (!v.fake && !key) quit('There is no Gemini key yet. Copy .env.example to .env.local and type your key there.\nTo watch it work for free, run: npm run tester:practice -- --fake');
const ai = v.fake ? createFakeAI(fakeScripts[tester.id]!, fakeProblems[tester.id]) : createGemini(key!, process.env.AI_MODEL?.trim() || 'gemini-3.8-flash');

const site = v.practice ? await startPracticeSite() : null;
const folder = join('runs', `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}-${tester.id}${v.fake ? '-fake' : ''}`);
console.log(`\n${tester.name}, ${tester.age}, is an AI tester. AI testers don't replace real people.`);
console.log(`Task: ${task}\nSite: ${v.practice ? 'Palm Cinema practice site' : v.url}\nAI:   ${v.fake ? 'FAKE (a written script, not a real result)' : ai.name}\n`);

try {
  const r = await runTester({
    link: site?.url ?? v.url!, task, tester, ai, limits, folder, headless: v.headless, allowLocal: site?.host,
    onNote: (note) => console.log(`    (${note})`),
    onStep: (s) => console.log(`${String(s.n).padStart(2)}. [${s.mood}] "${s.thought}"\n    ${s.did}${s.pageChanged || s.did.startsWith('stopped') || s.did === 'finished' ? '' : '  (nothing changed)'}`),
  });
  const cutOff = r.reason === 'ai_error' || r.reason === 'ai_limit';
  console.log(`\n${r.result.toUpperCase()}: ${r.message}`);
  console.log(`${r.steps.length} steps, ${r.seconds} seconds, about $${r.costUsd.toFixed(3)} (${r.usage.inputTokens} tokens in, ${r.usage.outputTokens} out)`);
  if (r.blockedHosts.length) console.log(`Blocked private addresses: ${r.blockedHosts.join(', ')}`);

  if (r.problemsError) console.log(`\nThe problem list failed: ${r.problemsError}`);
  else if (r.steps.length && !cutOff) {
    console.log(`\nProblems ${tester.name} reported: ${r.problems.length}${r.droppedProblems ? ` (${r.droppedProblems} dropped, no proof)` : ''}`);
    for (const p of r.problems) console.log(`  [${p.seriousness}] ${p.title} (steps ${p.steps.join(', ')})\n      ${p.why}`);
  }
  if (cutOff) console.log('This run is incomplete, so it does not count as a result.');
  else if (v.practice && !r.problemsError && r.steps.length) {
    const marks = markAgainstAnswers(r.problems), found = marks.filter((m) => m.foundBy).length;
    console.log(`\nPlanted problems found: ${found} of ${marks.length}${v.fake ? ' (scripted, so this proves nothing about the AI)' : ''}`);
    for (const m of marks) console.log(`  ${m.foundBy ? 'found ' : 'missed'}  ${m.planted.what}${m.foundBy ? `  <-  "${m.foundBy}"` : ''}`);
  }
  if (r.steps.length) console.log(`\nScreenshots and steps: ${relative('.', folder)}\n`);
  if (cutOff) process.exitCode = 1;
} finally { await site?.close(); }
