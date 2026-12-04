// The session reminder's List-Unsubscribe link (phase 8, RFC 8058; The Playner, Dec 4). Only a POST turns
// reminders off: a mail app's one-click POST, or the page's button. A GET changes nothing and opens the
// page, since mail scanners open every link. A bad or expired signature gets a 4xx and changes nothing.
import { db, hasDb } from '@/db';
import { turnOffReminders, unsubscribeLifter } from '@/lib/unsubscribe';

export const dynamic = 'force-dynamic';

const params = (req: Request) => {
  const u = new URL(req.url).searchParams;
  return [u.get('l'), u.get('t'), u.get('s')] as const;
};

export async function POST(req: Request) {
  const id = unsubscribeLifter(...params(req));
  if (!id) return new Response('This link isn’t valid.', { status: 400 });
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  await turnOffReminders(db(), id);
  const form = await req.formData().catch(() => null);
  if (form?.get('from') === 'page') return new Response(null, { status: 303, headers: { location: '/unsubscribe?done=1', 'cache-control': 'no-store' } });
  return new Response('Session reminders are off.', { status: 200, headers: { 'cache-control': 'no-store' } });
}

export async function GET(req: Request) {
  const [l, t, s] = params(req);
  if (!unsubscribeLifter(l, t, s)) return new Response('This link isn’t valid.', { status: 400 });
  const q = new URLSearchParams({ l: l!, t: t!, s: s! });
  return new Response(null, { status: 303, headers: { location: `/unsubscribe?${q}`, 'cache-control': 'no-store' } });
}
