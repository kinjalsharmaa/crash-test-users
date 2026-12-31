// One tester, one task: look, think, check, act, save, and repeat.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AIError, type Action, type Decision, type PastStep, type Problem, type TesterAI, type Usage } from '../ai/types.ts';
import { openBrowser } from '../browser/browser.ts';
import { hasRobotCheck, isLoginPage, openSite, siteMessages, type SiteProblem } from '../browser/open-site.ts';
import { shareChanged } from '../browser/looks-different.ts';
import { perform } from '../browser/perform.ts';
import type { Point } from '../browser/position.ts';
import type { Limits } from '../config/limits.ts';
import { openGate } from '../safety/gate.ts';
import { checkLink, type LinkProblem, type Resolve } from '../safety/link-checker.ts';
import type { Tester } from '../testers/types.ts';
import { keepProven } from './proof.ts';
import { whyStuck } from './stuck.ts';

export type SavedStep = {
  n: number; thought: string; mood: Decision['mood']; did: string; action: Action | null; point: Point | null;
  pageChanged: boolean; pageUrl: string; screenshot: string; seconds: number;
  view: number; // which screen this was: it goes up when the tester moves to another page or scrolls
};
export type Reason = 'task_done' | 'final_step' | 'stuck' | 'step_limit' | 'time_limit' | 'spend_limit' | 'needs_person' | 'user_stopped' | 'ai_error' | 'ai_limit' | LinkProblem | SiteProblem;
export type RunResult = {
  tester: string; task: string; link: string; ai: string; result: 'finished' | 'stuck' | 'stopped'; reason: Reason; message: string;
  steps: SavedStep[]; problems: Problem[]; droppedProblems: number; problemsError: string | null; blockedHosts: string[]; seconds: number; usage: Usage; costUsd: number;
};
export type RunOptions = {
  link: string; task: string; tester: Tester; ai: TesterAI; limits: Limits; folder: string; headless: boolean;
  allowLocal?: string;  // only for our own practice site
  resolve?: Resolve;    // lets tests pretend to be DNS
  onStep?: (step: SavedStep) => void;
  onNote?: (note: string) => void;
  onLook?: (n: number, picture: Buffer) => void; // what the tester sees now, before they think about step n
  control?: Control;
};
/** How a person pauses or stops a run while it is going. */
export type Control = { stop: AbortSignal; whilePaused: () => Promise<void> };

class TimeUp extends Error {}
class Stopped extends Error {}

export async function runTester(o: RunOptions): Promise<RunResult> {
  const started = Date.now();
  let deadline = started + o.limits.maxMs, pausedMs = 0;
  const steps: SavedStep[] = [], pictures = new Map<number, Buffer>();
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  const spend = (u: Usage) => { usage.inputTokens += u.inputTokens; usage.outputTokens += u.outputTokens; };
  const blockedHosts = new Set<string>();
  await mkdir(o.folder, { recursive: true });

  type End = Pick<RunResult, 'result' | 'reason' | 'message'>;
  const stop = (reason: Reason, message: string): End => ({ result: 'stopped', reason, message });
  const siteStop = (p: SiteProblem) => stop(p, siteMessages[p]);
  // Stop wins over whatever is happening, so nobody waits for the AI to answer first.
  const stopPressed = new Promise<never>((_, fail) => {
    const now = () => fail(new Stopped());
    if (o.control?.stop.aborted) now(); else o.control?.stop.addEventListener('abort', now, { once: true });
  });
  stopPressed.catch(() => {});
  const orStop = <T>(work: Promise<T>): Promise<T> => { work.catch(() => {}); return Promise.race([work, stopPressed]); };
  const pauseHere = async () => { // paused time is not the tester's fault either
    if (!o.control) return;
    const from = Date.now();
    await orStop(o.control.whilePaused());
    deadline += Date.now() - from; pausedMs += Date.now() - from;
  };
  const inTime = async <T>(work: Promise<T>, atLeast = 0): Promise<T> => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new TimeUp()), Math.max(atLeast, deadline - Date.now())); });
    try { return await Promise.race([work, late, stopPressed]); } finally { clearTimeout(timer); work.catch(() => {}); }
  };
  const asSeen = new Map<number, string>();
  // Asks the AI, and tries again if it is busy. That waiting is not the tester's fault, so it is added to their time.
  const askAI = async <T>(question: () => Promise<T>): Promise<T> => {
    for (let tries = 1; ; tries++) {
      const asked = Date.now();
      try { return await orStop(question()); } catch (error) {
        if (!(error instanceof AIError) || !error.temporary || tries >= o.limits.aiTries) throw error;
        o.onNote?.(`${error.message} Trying again (${tries + 1} of ${o.limits.aiTries}).`);
        await orStop(new Promise((done) => setTimeout(done, o.limits.aiRetryWaitMs * 2 ** (tries - 1))));
        deadline += Date.now() - asked;
      }
    }
  };
  const past = (): PastStep[] => steps.map(({ n, thought, mood, did }) => ({ n, thought, mood, did: asSeen.get(n) ?? did }));

  async function visit(): Promise<End> {
    let link = o.link;
    if (!o.allowLocal || new URL(link).host !== o.allowLocal) {
      const checked = await checkLink(link, o.resolve);
      if (!checked.ok) return stop(checked.reason, checked.message);
      link = checked.url;
    }
    const gate = await openGate({ allowLocal: o.allowLocal, resolve: o.resolve });
    let browser: Awaited<ReturnType<typeof openBrowser>> | undefined;
    try {
      browser = await openBrowser(o.tester, gate.url, o.headless);
      const problem = await orStop(openSite(browser.page(), link, Math.min(o.limits.pageLoadMs, o.limits.maxMs)));
      // The gate also says no to names that don't exist, so check that it really blocked something.
      if (problem) return siteStop(problem === 'blocked_link' && !gate.blocked.length ? 'not_found' : problem);
      await browser.page().waitForTimeout(o.limits.settleMs);
      await orStop(browser.quiet(o.limits.pageQuietMs)); // many sites fetch their content after they open
      let picture = await browser.page().screenshot({ caret: 'hide' }), view = 1;

      while (true) {
        await pauseHere();
        const page = browser.page();
        if (await hasRobotCheck(page)) return siteStop('no_robots');
        if (await isLoginPage(page)) return siteStop('login_needed');
        if (steps.length >= o.limits.maxSteps) return stop('step_limit', `Used all ${o.limits.maxSteps} steps.`);
        if (o.ai.costUsd(usage) >= o.limits.maxSpendUsd) return stop('spend_limit', 'Reached the spending limit for one tester.');

        // Look and think
        const n = steps.length + 1, pageUrl = page.url();
        o.onLook?.(n, picture);
        const d = await askAI(() => inTime(o.ai.nextStep({ task: o.task, tester: o.tester, screenshot: picture, past: past().slice(-o.limits.lastSteps), pageUrl }), o.limits.aiAnswerMs + 2000));
        if (Date.now() > deadline) throw new TimeUp();
        spend(d.usage);
        const screenshot = `step-${String(n).padStart(2, '0')}.png`;
        await writeFile(join(o.folder, screenshot), picture);
        pictures.set(n, picture);
        const save = (did: string, point: Point | null, pageChanged: boolean) => {
          const step: SavedStep = { n, thought: d.thought, mood: d.mood, did, action: d.action, point, pageChanged, pageUrl, screenshot, view, seconds: Math.round((Date.now() - started - pausedMs) / 1000) };
          steps.push(step); o.onStep?.(step);
        };

        if (d.needsPerson !== null) { save('stopped', null, false); return stop('needs_person', `The AI wanted a person to confirm this step, so it stopped. ${d.needsPerson}`); }
        if (d.finished) { save('finished', null, false); return { result: 'finished', reason: 'task_done', message: `${o.tester.name} says the task is done.` }; }

        // Check and act
        let did = 'did nothing', point: Point | null = null;
        if (d.action) {
          await pauseHere();
          await inTime(page.waitForTimeout(o.tester.pauseMs));
          const done = await inTime(perform(page, d.action, o.tester, o.limits.maxTypedLetters));
          ({ did, point } = done);
          if (done.didAsSeen && done.verdict.kind === 'allow') asSeen.set(n, done.didAsSeen);
          if (done.verdict.kind === 'final_step') { save(`stopped before ${done.verdict.why}`, point, false); return { result: 'finished', reason: 'final_step', message: `Reached ${done.verdict.why} and stopped there.` }; }
          if (done.verdict.kind === 'login_needed') { save(`stopped at ${done.verdict.why}`, point, false); return siteStop('login_needed'); }
          if (done.verdict.kind === 'refuse') did += `, but it was not allowed: ${done.verdict.why}`;
        }

        // See what changed
        const after = browser.page();
        await after.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
        await inTime(after.waitForTimeout(o.limits.settleMs));
        await inTime(browser.quiet(o.limits.pageQuietMs));
        const next = await inTime(after.screenshot({ caret: 'hide' }));
        const changed = shareChanged(picture, next);
        save(did, point, changed > 0);
        const scrolled = changed > 0 && (d.action?.name === 'scroll' || (d.action?.name === 'press_key' && /^Page|^Home$|^End$/i.test(d.action.key)));
        if (scrolled || after.url() !== pageUrl || changed > o.limits.newScreenShare) view++;
        picture = next;
        if (after.url().startsWith('chrome-error://')) return siteStop(gate.blocked.length ? 'blocked_link' : 'not_found');
        const why = whyStuck(steps, o.limits);
        if (why) return { result: 'stuck', reason: 'stuck', message: why };
      }
    } finally {
      gate.blocked.forEach((h) => blockedHosts.add(h));
      await browser?.close().catch(() => {}); // always close, even after an error
      await gate.close();
    }
  }

  let end: End;
  try { end = await visit(); } catch (error) {
    if (error instanceof Stopped) end = stop('user_stopped', 'You stopped the test.');
    else if (error instanceof TimeUp) end = stop('time_limit', `Ran out of time after ${Math.round(o.limits.maxMs / 1000)} seconds.`);
    else if (error instanceof AIError) { spend(error.usage); end = stop(error.usedUp ? 'ai_limit' : 'ai_error', error.message); }
    else throw error;
  }

  // Ask what went wrong, then keep only problems that point to real saved steps.
  let problems: Problem[] = [], droppedProblems = 0, problemsError: string | null = null;
  if (steps.length && end.reason !== 'ai_error' && end.reason !== 'ai_limit' && end.reason !== 'user_stopped' && end.reason !== 'spend_limit') {
    const show = steps.filter((s) => s.mood !== 'calm' || !s.pageChanged).slice(-6).map((s) => ({ n: s.n, png: pictures.get(s.n)! }));
    try {
      const found = await askAI(() => o.ai.findProblems({ task: o.task, tester: o.tester, steps: past(), screenshots: show, ending: end.message }));
      spend(found.usage);
      problems = keepProven(found.problems, steps.map((s) => s.n));
      droppedProblems = found.problems.length - problems.length;
    } catch (error) {
      if (error instanceof Stopped) problemsError = 'You stopped before the problem list was ready.';
      else if (!(error instanceof AIError)) throw error;
      else { spend(error.usage); problemsError = error.message; }
    }
  }
  const result: RunResult = {
    tester: o.tester.id, task: o.task, link: o.link, ai: o.ai.name, ...end, steps, problems, droppedProblems, problemsError,
    blockedHosts: [...blockedHosts], seconds: Math.round((Date.now() - started) / 1000), usage, costUsd: o.ai.costUsd(usage),
  };
  await writeFile(join(o.folder, 'result.json'), JSON.stringify(result, null, 2));
  return result;
}
