// /ops "Send each email to me" (phase 8, piece 20; The Playner, Dec 4): all eight emails (sign-in through results), from a made-up
// lifter, to the signed-in admin's own address, each subject starting "[Test] ". Sent at once, so Resend's
// accepted ids show on /ops; they count against the day's limit, and it won't start a run that would pass it.
import { db, hasDb } from '@/db';
import { emails } from '@/db/schema';
import { dayLimit, emailDay, resendSender } from '@/lib/email';
import { hasRole } from '@/lib/guard';
import { sampleEmails } from '@/lib/reminders';
import { viewerOf } from '@/lib/roles';
import { sessionFrom } from '@/lib/session';

export const dynamic = 'force-dynamic';

const back = (q: string) => new Response(null, { status: 303, headers: { location: `/ops?test=${q}#ops-emails`, 'cache-control': 'no-store' } });

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const v = await viewerOf(db(), sessionFrom(req));
  if (!hasRole(v, 'admin')) return new Response('Admins only', { status: 403 });
  if (!v!.email) return back('noaddress');
  const all = sampleEmails();
  const key = process.env.RESEND_API_KEY;
  if (key) {
    const { sent } = await emailDay(db());
    if (sent + all.length > dayLimit()) return back('limit');
  }
  const send = key ? resendSender(key) : null;
  for (const e of all) {
    const subject = `[Test] ${e.subject}`;
    const r = send ? await send({ to: v!.email, subject, text: e.body }) : null;
    await db().insert(emails).values({
      toEmail: v!.email, kind: 'test', subject, body: e.body,
      status: !r ? 'no_key' : r.ok ? 'sent' : 'failed', sentAt: r?.ok ? new Date() : null,
      providerId: r?.ok ? r.id || null : null, error: r && !r.ok ? r.error : null,
    });
  }
  return back(send ? 'sent' : 'nokey');
}

export const GET = () => new Response('Not found', { status: 404 });

