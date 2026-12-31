# Crash Test Users

See where people get stuck on your website. AI testers with different needs try one task while you watch.
They are AI. They don't replace real people.

**Live:** https://crash-test-users.vercel.app. Start with the [sample test](https://crash-test-users.vercel.app/test/sample): it's a scripted recording and always works.

> **Is your own website not working? [Watch the sample test](https://crash-test-users.vercel.app/test/sample) instead.** It needs no AI and no waiting.

New tests can fail for two reasons, and neither is about your website:

- **The testers are offline.** They run on my computer for now, so a new test may wait.
- **The AI is busy or used up.** I use Gemini's free tier. If one model can't answer, the app asks two others, but all three can be busy, and everyone shares the same small daily limit.

## Start it

You need Node 24 and a free [Supabase](https://supabase.com/dashboard) project.

1. `npm install && npx playwright install chromium`
2. Copy `.env.example` to `.env.local`.
3. In Supabase, fill in `.env.local`:
   - Project URL and publishable key: the [Connect](https://supabase.com/dashboard/project/_?showConnect=true) window.
   - Secret key: [Settings > API Keys](https://supabase.com/dashboard/project/_/settings/api-keys/). Never share it.
4. Paste `supabase/setup.sql` into the [SQL Editor](https://supabase.com/dashboard/project/_/sql/new) and run it. Run it again after an update: it keeps your tests.
5. Turn on [anonymous sign-ins](https://supabase.com/dashboard/project/_/auth/providers).
6. `npm run setup:check` tells you if anything is missing.
7. `npm run dev`, then open http://localhost:3200

### Turn on GitHub sign-in (optional)

Guests can do everything except keep their tests for good.

1. Make a [GitHub OAuth app](https://github.com/settings/applications/new). Homepage: `http://localhost:3200`. Callback: `https://<your-project>.supabase.co/auth/v1/callback`.
2. In Supabase, open [Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers) > GitHub. Turn it on and paste the client ID and secret there, nowhere else.
3. In [URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration), add `http://localhost:3200/signed-in` to the redirect URLs.

The scripted demo is free and uses no AI. Real tests need a [Gemini key](https://aistudio.google.com/apikey).
Only test websites you own or have permission to test.

## How it works

```
website  --start_test-->  database  <--take_next_run--  worker  --screenshot-->  Gemini
   ^                         |                             |   <--one step------
   +------ live updates -----+ <---- steps, screenshots ---+---> real browser
```

- The **website** only has a public key. It can read your own tests and call a few functions, nothing else.
- The **worker** (`src/worker`) has the secret key. It runs the browser and saves every step.
- Two testers run at a time (`atOnce` in `src/config/limits.ts`). The others wait their turn.
- When all have ended, the worker writes the **report** (`src/worker/do-report.ts`). The AI may group problems and suggest fixes, but plain code (`src/run/make-report.ts`) decides what stays. A problem without a saved step can't appear.
- The **automatic check** uses axe-core on the first page and is shown apart from the testers.
- The before and after **sketches** sit in a locked frame: no scripts, no links, nothing loads.
- The **privacy rules** live in the database (`supabase/setup.sql`), so a mistake in the website can't leak a test. One function, `can_read`, decides: you started the test, or you opened its share link and the link is still on.
- **Signing in** moves a guest's tests with a ticket that works once, for one hour (`src/data/account.ts`).
- **Before and after** only compares the same site, task and testers. It says "not seen this time", never "fixed": AI testers can miss things.
- **Busy AI:** each Gemini model has its own free limit. If one is busy or used up, the next one in `backupModels` (`src/config/limits.ts`) takes over. The run saves which models answered.
- **Limits:** 3 real tests per person in 24 hours, and $1 of AI a day for everyone. Change them in `src/config/limits.ts`, then restart. A guest can get 3 more by clearing the browser, so the $1 limit is the one that protects your money.
- **Deleting** removes your rows at once. The worker deletes the screenshots within about a minute, or when it next runs. Screenshots of every test go after 30 days.

## Going online

| Part | Where | Why |
|---|---|---|
| Website | Vercel | Made for Next.js |
| Worker and its browser | My computer (`npm run dev`) | It needs a real browser for minutes at a time, which doesn't suit Vercel. Free this way, but it's off when the computer is |
| Database, sign-in, screenshots | Supabase | Same project as on your computer |
| "Are you human?" check | Cloudflare Turnstile | Stops robots from making thousands of guests |

- **Vercel needs** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never the secret key.
- **Your own copy** needs its own Turnstile site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, or `off`.
- **To run the worker all day**, a host like Railway can use `worker.Dockerfile` and `railway.json`. I haven't seen this setup run a test yet. It needs `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY` and `AI_MODEL`. Set `TESTERS_AT_ONCE=1` if it runs out of memory.
- **Supabase needs** the Turnstile secret, and the online address in its redirect URLs.
- Two workers can share the same queue. Either may pick up a test.
- **Why not Browserbase?** Every connection a tester makes goes through our own gate (`src/safety/gate.ts`), which blocks private addresses. Browserbase only allows that on a paid plan.
- The **saved sample** lives in `public/sample`. Replace it with `npm run sample:save <test id>` (practice site only).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Website and worker together |
| `npm run web` | Only the website |
| `npm run tester:practice -- --fake` | Stage 1 in the terminal, free |
| `npm run tester:practice -- --tester omar --fake` | The same with another tester |
| `npm test` | Tests for the rules, the database and the worker |
| `npm run test:web` | Tests the website in a real browser |
| `npm run check` | Type check |

Set `SHOW_BROWSER=yes` in `.env.local` to see the worker's browser.
