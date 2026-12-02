// Sign-in links (plan 5.13, piece 16): a link works for 15 minutes, once. Only its sha256 is stored.
// "No such email" looks exactly like a sent link on screen, and the email to that address says
// there's no account, so nobody can tell from the page who has one.
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { emails, emailTokens, lifters } from '@/db/schema';
import { queueEmail } from '@/lib/email';
import { EMAIL_RE, normalEmail } from '@/lib/join';

export const LINK_MINUTES = 15;
/** At most this many sign-in emails an hour to one address, so nobody can spend the day's email limit on one inbox. */
export const LINKS_PER_HOUR = 5;
/** The cookie that carries her address from the form to "Check your email" (never the URL). */
export const SENT_COOKIE = 'fm_link_sent';

export const SIGNIN_SUBJECT = 'Your First Meet sign-in link';
export const signinBody = (link: string) => `Tap to sign in: ${link}. It works for 15 minutes, once. If you didn't ask for this, you can ignore it.`;
export const NO_ACCOUNT_SUBJECT = 'Your First Meet sign-in link';
export const noAccountBody = (joinLink: string) => `Someone asked to sign in to First Meet with this email, but there's no account. Join at ${joinLink}.`;

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** The site's own address, for links in emails: SITE_URL if set, else the request's host. */
export function siteOrigin(req: Request, env = process.env) {
  if (env.SITE_URL) return env.SITE_URL.replace(/\/$/, '');
  const u = new URL(req.url);
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? u.host;
  const proto = req.headers.get('x-forwarded-proto') ?? u.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/** An account for sign-in: a paid, activated lifter (an unpaid row has no `email`). */
export async function accountFor(db: Db, email: string) {
  const [l] = await db.select({ id: lifters.id }).from(lifters)
    .where(and(eq(lifters.email, normalEmail(email)), isNull(lifters.deletedAt), eq(lifters.isDemo, false)));
  return l ?? null;
}

/** A new link for an account's email, stored as a hash. */
export async function newLink(db: Db, email: string, origin: string, now = new Date()) {
  const token = randomBytes(32).toString('base64url');
  await db.insert(emailTokens).values({ tokenHash: hashToken(token), email: normalEmail(email), expiresAt: new Date(now.getTime() + LINK_MINUTES * 60_000) });
  return `${origin}/signin/link?t=${token}`;
}

/** Queues her sign-in email (5.13, also the welcome email after paying). */
export async function queueSigninEmail(db: Db, lifterId: string, email: string, origin: string, now = new Date()) {
  const link = await newLink(db, email, origin, now);
  await queueEmail(db, { lifterId, kind: 'signin', subject: SIGNIN_SUBJECT, body: signinBody(link) });
}

async function sentLastHour(db: Db, email: string, now: Date) {
  const [r] = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from ${emails} e left join ${lifters} l on l.id = e.lifter_id
    where e.kind = 'signin' and coalesce(e.to_email, l.email) = ${email} and e.created_at > ${new Date(now.getTime() - 3_600_000).toISOString()}`);
  return r.n;
}

/**
 * "Email me a link": a link to an account, or the "no account" email to anyone else. The page shows
 * the same "Check your email" either way. Returns false only when the email isn't an email.
 */
export async function requestLink(db: Db, raw: string, origin: string, now = new Date()): Promise<boolean> {
  const email = normalEmail(raw);
  if (!EMAIL_RE.test(email) || email.length > 254) return false;
  if ((await sentLastHour(db, email, now)) >= LINKS_PER_HOUR) return true;
  const account = await accountFor(db, email);
  if (account) await queueSigninEmail(db, account.id, email, origin, now);
  else await queueEmail(db, { toEmail: email, kind: 'signin', subject: NO_ACCOUNT_SUBJECT, body: noAccountBody(`${origin}/join`) });
  return true;
}

/** Uses a link: the account it signs in, or null when it's expired, used, unknown, or the account is gone. */
export async function redeemLink(db: Db, token: string, now = new Date()): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const [t] = await db.update(emailTokens).set({ usedAt: now })
    .where(and(eq(emailTokens.tokenHash, hashToken(token)), isNull(emailTokens.usedAt), gt(emailTokens.expiresAt, now)))
    .returning({ email: emailTokens.email });
  if (!t) return null;
  return (await accountFor(db, t.email))?.id ?? null;
}
