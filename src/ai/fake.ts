// A pretend AI that follows a script. It is free and always does the same thing, so tests can trust it.
import type { Action, Decision, Problem, ReportGroup, TesterAI } from './types.ts';

export type ScriptLine = { thought: string; mood?: Decision['mood']; finished?: boolean; action?: Action; needsPerson?: string };

export function createFakeAI(script: ScriptLine[], problems: Problem[] = [], report: (Omit<ReportGroup, 'problems'> & { match: RegExp })[] = []): TesterAI {
  let i = 0;
  const usage = { inputTokens: 0, outputTokens: 0 };
  return {
    name: 'fake', isFake: true, costUsd: () => 0,
    async nextStep() {
      const line = script[Math.min(i++, script.length - 1)]!; // the last line repeats
      return { thought: line.thought, mood: line.mood ?? 'calm', finished: line.finished ?? false, action: line.action ?? null, needsPerson: line.needsPerson ?? null, usage };
    },
    async findProblems() { return { problems, usage }; },
    async writeReport(q) {
      const groups = report.map(({ match, ...group }) => ({ ...group, problems: q.problems.filter((p) => match.test(p.title)).map((p) => p.number), same_as: q.earlier?.find((e) => e.title === group.title)?.number }));
      return { groups: groups.filter((g) => g.problems.length > 0), usage };
    },
  };
}
