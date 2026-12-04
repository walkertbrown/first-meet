// POST /api/join/about (5.9, step 2): the card, birth year and email, onto her unpaid row.
import { eq } from 'drizzle-orm';
import { db, hasDb } from '@/db';
import { meets } from '@/db/schema';
import { joinFrom, parseAbout, saveAbout } from '@/lib/join';
import { joinCookie, seeOther, wantsJson } from '@/lib/join-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const s = joinFrom(req);
  if (!s) return wantsJson(req) ? Response.json({ next: '/join' }) : seeOther('/join');
  const [meet] = await db().select().from(meets).where(eq(meets.id, s.m));
  if (!meet) return wantsJson(req) ? Response.json({ next: '/join' }) : seeOther('/join');
  const meetYear = (meet.opensAt ?? new Date()).getUTCFullYear();
  const form = await req.formData().catch(() => new FormData());
  const r = parseAbout(form, s.d, meetYear);
  if (!r.ok) {
    if (wantsJson(req)) return Response.json({ errors: r.errors }, { status: 400 });
    return seeOther(`/join/about?e=${Object.keys(r.errors).join(',')}`);
  }
  const p = await saveAbout(db(), s, r.about, meetYear);
  const cookie = joinCookie({ m: s.m, d: s.d, p });
  if (wantsJson(req)) return new Response(JSON.stringify({ next: '/join/ready' }), { headers: { 'content-type': 'application/json', 'set-cookie': cookie } });
  return seeOther('/join/ready', [cookie]);
}

export const GET = () => seeOther('/join/about');
