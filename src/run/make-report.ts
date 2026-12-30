// Turns what every tester said into one list: duplicates together, worst first, each with a fix.
// The AI only suggests. This code decides what is kept, so nothing without proof can appear.
import type { Problem, ReportGroup } from '../ai/types.ts';

export type Found = Problem & { id: number; tester: string };
export type Finding = { title: string; why: string; seriousness: Problem['seriousness']; fix: string | null; before: string | null; after: string | null; guidelines: string[]; problems: number[]; sameAs: number | null };

const rank = { serious: 0, medium: 1, small: 2 };
const worst = (all: Found[]) => all.map((p) => p.seriousness).sort((a, b) => rank[a] - rank[b])[0]!;

/** Sketches are shown in a locked frame. Anything that could load, run or link somewhere is refused as well. */
export function safeSketch(html: string): string | null {
  const bad = /<\s*\/?\s*(script|iframe|frame|object|embed|link|meta|base|form|img|image|video|audio|source|svg|math|a)\b|\bon\w+\s*=|javascript:|url\s*\(|@import|srcdoc|src\s*=|href\s*=/i;
  return html.trim() && !bad.test(html) ? html.trim() : null;
}

/** groups = null when the AI could not help: then every problem stands on its own, without a fix. */
export function makeReport(found: Found[], groups: ReportGroup[] | null, earlier: { id: number }[] = []): Finding[] {
  const left = new Map(found.map((p, i) => [i + 1, p])); // the AI was given numbers 1, 2, 3...
  const findings: Finding[] = [];
  for (const g of groups ?? []) {
    const mine = [...new Set(g.problems)].flatMap((n) => { const p = left.get(n); left.delete(n); return p ? [p] : []; });
    if (!mine.length) continue; // the AI made this one up, or used it already
    const before = safeSketch(g.before), after = safeSketch(g.after);
    findings.push({ title: g.title, why: g.why, seriousness: worst(mine), fix: g.fix, before: before && after ? before : null, after: before && after ? after : null, guidelines: g.guidelines, problems: mine.map((p) => p.id), sameAs: earlier[(g.same_as ?? 0) - 1]?.id ?? null });
  }
  // Whatever the AI forgot still counts
  for (const p of left.values()) findings.push({ title: p.title, why: p.why, seriousness: p.seriousness, fix: null, before: null, after: null, guidelines: [], problems: [p.id], sameAs: null });
  const people = (f: Finding) => new Set(f.problems.map((id) => found.find((p) => p.id === id)!.tester)).size;
  return findings.sort((a, b) => rank[a.seriousness] - rank[b.seriousness] || people(b) - people(a));
}
