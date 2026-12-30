// The three problems planted in the practice site. The AI never sees this file:
// it is only used after a run, to mark the tester's own findings.
export type Planted = { id: string; what: string; mustMention: RegExp[] };

export const planted: Planted[] = [
  { id: 'seat', what: 'A chosen seat looks the same as a free one',
    mustMention: [/\bseats?\b/i, /select|chosen|chose|pick|click|highlight/i, /feedback|chang|show|sign|visib|visual|indicat|confirm|same|unclear|know|tell|respon|highlight/i] },
  { id: 'continue', what: 'The Continue button is too pale to notice',
    mustMention: [/continue|\bbutton\b/i, /pale|faint|faded|light|gr[ae]y|disabled|inactive|contrast|hard to (see|find|notice|read)|invisible|barely/i] },
  { id: 'concession', what: "'Concession' is not explained", mustMention: [/concession/i] },
];

export type Match = { planted: Planted; foundBy: string | null };

export function markAgainstAnswers(problems: { title: string; why: string }[]): Match[] {
  return planted.map((p) => {
    const hit = problems.find((q) => p.mustMention.every((word) => word.test(`${q.title}. ${q.why}`)));
    return { planted: p, foundBy: hit?.title ?? null };
  });
}
