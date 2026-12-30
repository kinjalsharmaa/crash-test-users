// Checks a link before a test starts, so a private address gets a clear answer straight away.
// The worker checks it again, because this check alone could be skipped.
import { z } from 'zod';
import { checkLink } from '../../../src/safety/link-checker.ts';

const question = z.object({ link: z.string().max(2000) });
export async function POST(request: Request) {
  const asked = question.safeParse(await request.json().catch(() => null));
  if (!asked.success) return Response.json({ ok: false, message: 'Paste a link first.' }, { status: 400 });
  return Response.json(await checkLink(asked.data.link));
}
