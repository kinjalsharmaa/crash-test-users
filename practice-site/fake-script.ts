// Scripts for the fake AI, so you can watch the whole thing work for free.
// Every thought, problem and fix here was written by hand. They are NOT test results.
import type { ScriptLine } from '../src/ai/fake.ts';
import type { Problem, ReportGroup } from '../src/ai/types.ts';

type Mood = ScriptLine['mood'];
/** Turns positions in pixels into the AI's 1000 x 1000 grid, for one screen size. */
const on = (width: number, height: number) => ({
  click: (x: number, y: number, thought: string, mood?: Mood): ScriptLine => ({ thought, mood, action: { name: 'click', x: (x / width) * 1000, y: (y / height) * 1000 } }),
  scroll: (thought: string): ScriptLine => ({ thought, action: { name: 'scroll', x: 500, y: 500, direction: 'down', magnitude_in_pixels: 600 } }),
});
const press = (key: string, times: number, thought: string, mood?: Mood): ScriptLine => ({ thought, mood, action: { name: 'press_key', key, times } });
const laptop = on(1280, 720), phone = on(390, 844), tablet = on(656, 944);

export const fakeScripts: Record<string, ScriptLine[]> = {
  lena: [
    laptop.click(610, 188, 'I will pick Friday the 8th.'),
    laptop.click(483, 371, 'The evening time is 20:45.'),
    laptop.click(745, 463, "I don't know what 'Concession' means. I will add adults.", 'unsure'),
    laptop.click(745, 463, 'One more adult.'),
    laptop.click(944, 305, 'Now a seat in the middle.'),
    laptop.click(985, 305, 'Did that work? The seat looks the same.', 'unsure'),
    laptop.click(1182, 490, 'Is that pale thing a button?', 'unsure'),
    laptop.click(442, 344, 'I can see my booking. I will press pay.'),
  ],
  omar: [
    phone.click(247, 338, 'Friday the 8th. Easy.'),
    phone.click(159, 521, 'Evening. 20:45.'),
    phone.click(359, 613, 'Two adults.'),
    phone.click(359, 613, 'And one more.'),
    phone.scroll('Seats must be further down.'),
    phone.click(139, 624, 'These seats are tiny on my phone.', 'unsure'),
    phone.click(171, 624, 'And the one next to it.'),
    phone.click(316, 823, 'There’s Continue. It looks switched off, but I’ll try.', 'unsure'),
    phone.click(74, 324, 'Done. Pay is next.'),
  ],
  mei: [
    laptop.click(610, 188, 'The calendar is clear. Friday, 8.'),
    laptop.click(483, 371, '20:45 is the evening one.'),
    laptop.click(745, 463, 'Plus for adults.'),
    laptop.click(745, 463, 'Two now.'),
    laptop.click(985, 305, 'I’ll take this seat.'),
    laptop.click(1055, 305, 'I can’t see which seat I picked. I’ll choose the next one.', 'unsure'),
    laptop.click(1182, 490, 'Where do I go next? Oh, there, in pale grey.', 'unsure'),
    laptop.click(442, 344, 'The booking looks right.'),
  ],
  rosa: [
    tablet.click(418, 338, 'Friday the 8th of January.'),
    tablet.click(159, 521, 'The evening showing is at 20:45.'),
    tablet.click(625, 613, 'Two adults, please.'),
    tablet.click(625, 613, 'And the second.'),
    tablet.scroll('Now I need the seats.'),
    tablet.click(252, 738, 'I would like this one, in the fifth row.'),
    tablet.click(252, 738, 'I picked a seat, but nothing tells me if it worked.', 'unsure'),
    tablet.click(252, 738, 'Still the same. I can’t tell if I have a seat.', 'stuck'),
  ],
  aarav: [
    press('Tab', 11, 'I’ll tab to Friday the 8th.'),
    press('Enter', 1, 'Enter to choose it.'),
    press('Tab', 20, 'Every day is a stop. I’m still in the calendar.', 'unsure'),
    press('Tab', 5, 'That took 25 presses to leave the calendar.', 'unsure'),
    press('Enter', 1, '20:45, chosen.'),
    press('Tab', 2, 'On to the tickets.'),
    press('Enter', 1, 'One adult.'),
    press('Enter', 1, 'Two adults.'),
    press('Tab', 20, 'Now through the seats, one by one.'),
    press('Tab', 15, 'Row E, near the middle.'),
    press('Enter', 1, 'I’ll choose this seat.'),
    press('Enter', 1, 'Nothing changed. Is it chosen or not?', 'unsure'),
    press('Enter', 1, 'I can’t tell if this seat is mine.', 'stuck'),
  ],
};

export const fakeProblems: Record<string, Problem[]> = {
  lena: [
    { title: 'Seats show no feedback', why: 'The seat I picked looked the same.', seriousness: 'serious', steps: [5, 6] },
    { title: 'Concession is unclear', why: 'I did not know the word.', seriousness: 'medium', steps: [3] },
    { title: 'A problem with no proof', why: 'This points to a step that never happened, so the app must drop it.', seriousness: 'small', steps: [99] },
  ],
  omar: [
    { title: 'Seats are too small to tap', why: 'They are tiny and close together on my phone.', seriousness: 'medium', steps: [6] },
    { title: 'Continue looks switched off', why: 'It is so pale that I nearly ignored it.', seriousness: 'medium', steps: [8] },
  ],
  mei: [
    { title: 'My chosen seat looks free', why: 'I could not see which seat I had picked.', seriousness: 'medium', steps: [6] },
    { title: 'Continue is hard to find', why: 'It is pale grey on white.', seriousness: 'medium', steps: [7] },
  ],
  rosa: [{ title: 'Nothing shows that a seat is chosen', why: 'I tapped a seat three times and it always looked the same.', seriousness: 'serious', steps: [6, 7, 8] }],
  aarav: [
    { title: 'I can’t tell if a seat is chosen', why: 'Pressing Enter on a seat changes nothing on the page.', seriousness: 'serious', steps: [11, 12, 13] },
    { title: 'The calendar takes 25 key presses to leave', why: 'Tab stops on every single day.', seriousness: 'medium', steps: [3, 4] },
  ],
};

// The written report. "match" finds the problems above that belong together.
const page = (body: string) => `<div style="font:16px/1.4 system-ui;color:#12292d;padding:28px">${body}</div>`;
const seat = (chosen: boolean) => `<span style="display:inline-grid;vertical-align:top;place-items:center;width:54px;height:46px;margin:0 8px 8px 0;border-radius:12px 12px 5px 5px;font-weight:700;${chosen ? 'background:#0b5a5e;color:#fff">✓' : 'background:#cfe3e3">'}</span>`;
const seats = (chosen: boolean) => page(`<h2 style="margin:0 0 16px">Choose seats</h2>${seat(false)}${seat(false)}${seat(chosen)}${seat(chosen)}${seat(false)}<p style="margin:14px 0 0;font-weight:700">${chosen ? 'Seats E4 and E5 chosen' : '&nbsp;'}</p>`);
const next = (style: string) => page(`<h2 style="margin:0 0 4px">Total £20.50</h2><p style="margin:0 0 18px">Includes a £1.50 booking fee.</p><button style="font:inherit;padding:14px 34px;border-radius:8px;${style}">Continue</button>`);
const ticket = (name: string, note: string) => page(`<h2 style="margin:0 0 14px">Tickets</h2><div style="border-bottom:1px solid #9cb3b5;padding:12px 0"><b>${name}</b> £7.00${note && `<br>${note}`}</div>`);
const sizes = (px: number, gap: number) => page(`<h2 style="margin:0 0 16px">Choose seats</h2>${`<span style="display:inline-block;width:${px}px;height:${px}px;margin:0 ${gap}px ${gap}px 0;border-radius:8px;background:#cfe3e3"></span>`.repeat(5)}`);
const calendar = (note: string) => page(`<h2 style="margin:0 0 16px">January 2027</h2><p style="font-size:22px;letter-spacing:12px;margin:0">4 5 6 7 <b style="background:#0b5a5e;color:#fff;padding:6px 4px 6px 12px;border-radius:6px">8</b> 9 10</p><p style="margin:20px 0 0">${note}</p>`);

export const fakeReport: (Omit<ReportGroup, 'problems'> & { match: RegExp })[] = [
  { match: /seat.*(feedback|chosen|free)/i, title: 'A chosen seat looks free', why: 'People press again and undo their own choice.', guidelines: ['1.4.1', '4.1.3'],
    fix: 'Give a chosen seat a tick and a dark fill. Then say it in words: “Seats E4 and E5 chosen”.', before: seats(false), after: seats(true) },
  { match: /continue/i, title: 'Continue is easy to miss', why: 'People stop because the next step looks switched off.', guidelines: ['1.4.3', '1.4.11'],
    fix: 'Use dark text or a solid colour, so Continue stands out as the next step.', before: next('border:1px solid #e6eded;background:#f6f9f9;color:#b9c6c8'), after: next('border:0;background:#0b5a5e;color:#fff;font-weight:700') },
  { match: /concession/i, title: 'Concession is not explained', why: 'People may pay too much, or pick the wrong ticket.', guidelines: ['3.1.3'],
    fix: 'Say who it is for: “Under 16, student or over 60”.', before: ticket('Concession', ''), after: ticket('Reduced price', 'Under 16, student or over 60') },
  { match: /too small/i, title: 'Seats are too small on a phone', why: 'A thumb can easily hit the wrong seat.', guidelines: ['2.5.8'],
    fix: 'Make each seat at least 44 pixels wide on phones, and let people zoom in on the seat map.', before: sizes(26, 6), after: sizes(44, 10) },
  { match: /calendar/i, title: 'The calendar takes too many key presses', why: 'Keyboard users have to pass every day to go on.', guidelines: ['2.4.1'],
    fix: 'Make the calendar one Tab stop, and use the arrow keys to move between days.', before: calendar('Tab stops on all 31 days.'), after: calendar('One Tab stop. Arrow keys change the day.') },
];
