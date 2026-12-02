// POST /api/signin/link (5.13): "Email me a link". The same "Check your email" whether or not there's an account.
import { db, hasDb } from '@/db';
import { requestLink, SENT_COOKIE, siteOrigin } from '@/lib/auth';
import { seeOther } from '@/lib/join-http';
import { signValue } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return new Response('First Meet is having a moment', { status: 503 });
  const form = await req.formData().catch(() => new FormData());
  const email = String(form.get('email') ?? '');
  if (!(await requestLink(db(), email, siteOrigin(req)))) return seeOther('/signin?e=email');
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  // the page says where it went; the address rides in a short signed cookie, not the URL
  const sent = `${SENT_COOKIE}=${signValue({ e: email.trim().toLowerCase(), exp: Date.now() + 15 * 60_000 })}; Path=/signin; HttpOnly; SameSite=Lax; Max-Age=900${secure}`;
  return seeOther('/signin?sent=1', [sent]);
}

export const GET = () => seeOther('/signin');
