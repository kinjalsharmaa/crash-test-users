# Crash Test Users

AI testers with different needs try a task on a website, and say what they are thinking.
They are AI. They don't replace real people.

**Stage 1:** one tester (Lena), one task, run from the terminal.

```bash
npm install && npx playwright install chromium
npm run tester:practice -- --fake   # free: a written script, no AI
npm run tester:practice             # real AI on the practice site
npm run tester -- --url <link> --task "<task>"
npm test
```

Real runs need a Gemini key: copy `.env.example` to `.env.local` and type it there.
Only test websites you own or have permission to test.
