// A script for the fake AI, so you can watch the whole thing work for free.
// Its thoughts and problems were written by hand. They are NOT test results.
import type { ScriptLine } from '../src/ai/fake.ts';
import type { Problem } from '../src/ai/types.ts';

const at = (x: number, y: number) => ({ x: (x / 1280) * 1000, y: (y / 720) * 1000 }); // pixels to grid
export const fakeScript: ScriptLine[] = [
  { thought: 'I will pick Friday the 8th.', action: { name: 'click', ...at(610, 188) } },
  { thought: 'The evening time is 20:45.', action: { name: 'click', ...at(483, 371) } },
  { thought: "I don't know what 'Concession' means. I will add adults.", mood: 'unsure', action: { name: 'click', ...at(745, 463) } },
  { thought: 'One more adult.', action: { name: 'click', ...at(745, 463) } },
  { thought: 'Now a seat in the middle.', action: { name: 'click', ...at(944, 305) } },
  { thought: 'Did that work? The seat looks the same.', mood: 'unsure', action: { name: 'click', ...at(985, 305) } },
  { thought: 'Is that pale thing a button?', mood: 'unsure', action: { name: 'click', ...at(1182, 490) } },
  { thought: 'I can see my booking. I will press pay.', action: { name: 'click', ...at(442, 344) } },
];
export const fakeProblems: Problem[] = [
  { title: 'Scripted: seats show no feedback', why: 'The seat I picked looked the same.', seriousness: 'serious', steps: [5, 6] },
  { title: 'Scripted: Concession is unclear', why: 'I did not know the word.', seriousness: 'medium', steps: [3] },
  { title: 'Scripted: a problem with no proof', why: 'This points to a step that never happened, so the app must drop it.', seriousness: 'small', steps: [99] },
];
