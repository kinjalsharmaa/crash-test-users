import { describe, expect, it } from 'vitest';
import type { ReportGroup } from '../src/ai/types.ts';
import { makeReport, safeSketch, type Found } from '../src/run/make-report.ts';

const p = (id: number, tester: string, seriousness: Found['seriousness'] = 'medium'): Found => ({ id, tester, title: `t${id}`, why: 'w', seriousness, steps: [1] });
const g = (problems: number[], title: string): ReportGroup => ({ problems, title, why: 'w', fix: 'f', before: '<p>a</p>', after: '<p>b</p>', guidelines: [] });

describe('the report', () => {
  it('puts duplicates together and sorts by seriousness, then by how many people', () => {
    const r = makeReport([p(11, 'mei', 'small'), p(12, 'omar'), p(13, 'lena'), p(14, 'rosa', 'serious'), p(15, 'omar')], [g([1], 'small'), g([2], 'one'), g([3, 5], 'two'), g([4], 'serious')]);
    expect(r.map((f) => [f.title, f.problems])).toEqual([['serious', [14]], ['two', [13, 15]], ['one', [12]], ['small', [11]]]);
  });
  it('takes the worst seriousness from the testers, never from the AI', () => expect(makeReport([p(1, 'mei', 'small'), p(2, 'omar', 'serious')], [g([1, 2], 'x')])[0]!.seriousness).toBe('serious'));
  it('drops problems the AI made up, and keeps the ones it forgot', () => {
    const r = makeReport([p(1, 'mei'), p(2, 'omar')], [g([9], 'made up'), g([1, 1], 'real'), g([1], 'used twice')]);
    expect(r.map((f) => [f.title, f.problems, f.fix])).toEqual([['real', [1], 'f'], ['t2', [2], null]]);
  });
  it('still works when the AI could not help', () => expect(makeReport([p(1, 'mei')], null)).toMatchObject([{ title: 't1', fix: null, before: null }]));
  it('refuses sketches that could run, load or link to anything', () => {
    for (const bad of ['<script>x</script>', '<img src=x>', '<b onclick="x">', '<a href="//x">x</a>', '<p style="background:url(//x)">', '<meta http-equiv=refresh>', '<style>@import "x"</style>', '<svg/onload=x>', '<ScRiPt >', ' ']) expect(safeSketch(bad), bad).toBeNull();
    expect(safeSketch('<button style="color:#fff">Continue</button>')).toContain('Continue');
    expect(makeReport([p(1, 'mei')], [{ ...g([1], 'x'), after: '<script></script>' }])[0]).toMatchObject({ before: null, after: null, fix: 'f' });
  });
  it('says which problems were there last time, and ignores numbers that make no sense', () => {
    const r = makeReport([p(1, 'mei'), p(2, 'omar'), p(3, 'lena')], [{ ...g([1], 'a'), same_as: 2 }, { ...g([2], 'b'), same_as: 9 }, g([3], 'c')], [{ id: 70 }, { id: 71 }]);
    expect(r.map((f) => [f.title, f.sameAs])).toEqual([['a', 71], ['b', null], ['c', null]]);
  });
});
