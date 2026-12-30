# Crash Test Users

See where people get stuck on your website. AI testers with different needs try one task while you watch.
They are AI. They don't replace real people.

**Now:** Stage 3. Five testers, watched live, then a report where every problem opens the steps that prove it. Accounts and share links come next.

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

The scripted demo is free and uses no AI. Real tests need a [Gemini key](https://aistudio.google.com/apikey).
Only test websites you own or have permission to test.

## How it works

```
website  --start_test-->  database  <--take_next_run--  worker  --screenshot-->  Gemini
   ^                         |                             |   <--one step------
   +------ live updates -----+ <---- steps, screenshots ---+---> real browser
```

- The **website** only has a public key. It can read your own tests and call two functions, nothing else.
- The **worker** (`src/worker`) has the secret key. It runs the browser and saves every step.
- Two testers run at a time (`atOnce` in `src/config/limits.ts`). The others wait their turn.
- When all have ended, the worker writes the **report** (`src/worker/do-report.ts`). The AI may group problems and suggest fixes, but plain code (`src/run/make-report.ts`) decides what stays. A problem without a saved step can't appear.
- The **automatic check** uses axe-core on the first page and is shown apart from the testers.
- The before and after **sketches** sit in a locked frame: no scripts, no links, nothing loads.
- The **privacy rules** live in the database (`supabase/setup.sql`), so a mistake in the website can't leak a test.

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
