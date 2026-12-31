// Asks Cloudflare "is this a real visitor?" before someone becomes a guest. Most people never see anything.
// Supabase checks the answer, so skipping this file doesn't help a robot.
type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void };
const script = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

// This key is public: every visitor's browser sees it, and it only works on our own addresses. The secret one is in Supabase.
// Using your own copy of this app? Put your own key in NEXT_PUBLIC_TURNSTILE_SITE_KEY, or "off" to skip the check.
const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '0x4AAAAAAHK5gz_p15pu_BHq';

let loading: Promise<Turnstile> | null = null;
const load = () => (loading ??= new Promise<Turnstile>((done, fail) => {
  const s = Object.assign(document.createElement('script'), { src: script, async: true });
  const no = () => { s.remove(); loading = null; fail(new Error('human_check')); };
  s.onload = () => { const t = (window as unknown as { turnstile?: Turnstile }).turnstile; if (t) done(t); else no(); };
  s.onerror = no;
  document.head.append(s);
}));

/** A one-time token, or undefined when the check is switched off. */
export async function proveHuman(): Promise<string | undefined> {
  if (sitekey === 'off') return undefined;
  const t = await load(), box = document.createElement('div');
  box.className = 'human'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Quick check that you’re a person');
  document.body.append(box);
  let id: string | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<string>((done, fail) => {
      const no = () => fail(new Error('human_check'));
      timer = setTimeout(no, 120_000);
      id = t.render(box, { sitekey, appearance: 'interaction-only', theme: 'light', callback: done, 'error-callback': (code: string) => { console.warn(`Cloudflare’s check stopped with code ${code}`); no(); return true; }, 'timeout-callback': no });
    });
  } finally { clearTimeout(timer); if (id) t.remove(id); box.remove(); }
}
