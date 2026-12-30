// Decides what a tester may do, by looking at the real element on the page.
// The AI's opinion doesn't matter here: these rules are plain code.
export type Target = {
  tag: string; type: string; text: string; field: string; // field = name, id, label, autocomplete...
  textShows: boolean; isLink: boolean; download: boolean; submitText: string | null; // submitText = the button Enter would press
};
export type Verdict =
  | { kind: 'allow' }
  | { kind: 'refuse'; why: string }        // skip this action, the test carries on
  | { kind: 'final_step'; why: string }    // stop: the task counts as finished
  | { kind: 'login_needed'; why: string }; // stop: testers never sign in

const allow: Verdict = { kind: 'allow' };
const finalWords = /^(buy|purchase|pay|order|checkout and pay|send|submit|subscribe|donate|post|publish|apply|book now|reserve now)\b|\b(pay now|pay £|pay \$|place (your |my )?order|complete (your |my )?(order|purchase|booking|payment)|confirm (and pay|(your |my )?(order|purchase|booking|payment|reservation))|buy now|send (message|request|enquiry|inquiry))\b/i;
const accountWords = /\b(sign ?up|register|create (an |your |my )?account|join now|sign ?in|log ?in|continue with (google|apple|facebook|microsoft))\b/i;
const riskyWords = /^(delete|remove (my )?account|upload|download|attach|choose file)\b/i;
const cardField = /\bcc-|card.?(number|no\b)|\bcvv|\bcvc|security.?code|expiry|\biban\b|sort.?code|account.?number/i;

export function judgeClick(t: Target | null): Verdict {
  if (!t) return allow; // empty space
  if (t.type === 'password') return { kind: 'login_needed', why: 'a password box' };
  if (t.type === 'file' || t.download) return { kind: 'refuse', why: 'Testers never upload or download files.' };
  if (cardField.test(t.field)) return { kind: 'final_step', why: 'the payment details' };
  const text = t.text.trim();
  if (text.length > 60) return allow; // a block of text, not a button
  if (accountWords.test(text)) return { kind: 'login_needed', why: `"${text}"` };
  if (riskyWords.test(text)) return { kind: 'refuse', why: `Testers never press "${text}".` };
  // A plain link such as "Buy tickets" only opens another page, so it is not the final step.
  if (!t.isLink && finalWords.test(text)) return { kind: 'final_step', why: `"${text}"` };
  return allow;
}

/** Enter can press a button or send a whole form, so judge what it would really press. */
export function judgeKey(key: string, t: Target | null): Verdict {
  if (!allowedKeys.has(key)) return { kind: 'refuse', why: `Testers don't use the ${key} key.` };
  if (!t || (key !== 'Enter' && key !== 'Space')) return allow;
  const own = judgeClick(t);
  if (own.kind !== 'allow' || key !== 'Enter' || t.submitText === null) return own;
  return judgeClick({ ...t, tag: 'button', type: 'submit', text: t.submitText, isLink: false, field: '' });
}
export const allowedKeys = new Set(['Enter', 'Space', 'Tab', 'Shift+Tab', 'Escape', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);

/** Personal details are always swapped for obviously fake ones, whatever the AI typed. */
export function safeText(t: Target | null, typed: string, maxLetters: number): { verdict: Verdict; text: string } {
  const field = `${t?.type ?? ''} ${t?.field ?? ''}`;
  if (!t || !(/^(input|textarea|select)$/.test(t.tag) || t.type === 'editable')) return { verdict: { kind: 'refuse', why: 'No text box is selected.' }, text: '' };
  if (/password|one-time-code/i.test(field)) return { verdict: { kind: 'login_needed', why: 'a password box' }, text: '' };
  if (cardField.test(field)) return { verdict: { kind: 'final_step', why: 'the payment details' }, text: '' };
  let text = typed;
  if (/e-?mail/i.test(field) || /\S+@\S+/.test(typed)) text = 'test@example.com';
  else if (/\btel\b|phone|mobile/i.test(field)) text = '01632 960000'; // a number reserved for drama
  else if (/birth|\bdob\b|bday/i.test(field)) text = '01/01/2000';
  else if (/post.?code|\bzip/i.test(field)) text = 'ZZ99 9ZZ';
  else if (/address|street/i.test(field)) text = '1 Test Street';
  else if (/(first|last|full|given|family|sur|your).?name/i.test(field)) text = 'Test Person';
  else if (/(\d[ -]?){9,}/.test(typed)) text = '000';
  return { verdict: allow, text: text.slice(0, maxLetters) };
}
