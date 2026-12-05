// Email (plan 2: Resend, sender First Meet <meet@mail.bananafest-destiny.com>). Everything waits in
// `emails` and goes out in kind order, up to the day's limit (The Playner, Nov 28):
//   1. sign-in links (phase 6), so she can always get in;
//   2. "Soo just read your name";
//   3. the roll call's;
//   4. the replay's ("We'll email you").
// At the limit, sending stops for the day (UTC, as Resend counts it) and /ops says "Email limit
// reached today" with the count not sent. With no RESEND_API_KEY, each email is logged and marked
// `no_key`: nothing is sent, and nothing piles up to go out late once a key is set.
// Failed sends (The Playner, Dec 1): sends are paced under Resend's per-second limit. A 429 for going too
// fast, a 5xx or a network error is tried again after Retry-After if Resend gives one, else 5 s, 30 s,
// 2 min and 10 min, then it's failed; it keeps its place in the order while it waits. Any other 4xx fails
// at once. /ops counts the failed ones under ERRORS.
import { sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { emails, events, type EmailKind } from '@/db/schema';
import { unsubscribeHeaders } from '@/lib/unsubscribe';
import { wouldHaveSentOn } from '@/lib/would-have-sent';

/** A sign-in link's token taken out of a stored body once the email has gone: `email_tokens` keeps only its hash (3.2),
 *  so the database never holds a working link. Staging keeps it while it can't send, for "Emails it would have sent". */
export const scrubLinks = (body: string) => body.replace(/(\/signin\/link\?t=)[A-Za-z0-9_-]+/g, '$1sent');

export const SENDER = 'First Meet <meet@mail.bananafest-destiny.com>';
/** Item 127: the sending subdomain has no MX record, so every email's replies go to the root domain's forward (#reply-forward). */
export const REPLY_TO = 'First Meet <meet@bananafest-destiny.com>';
/** Piece 20's reminders (phase 8, The Playner, Dec 4), after the replay's, in this order. */
export const REMINDER_KINDS: EmailKind[] = ['results', 'live_hour', 'platform_open', 'meet_week', 'session_today'];
export const KIND_ORDER: EmailKind[] = ['signin', 'read', 'rollcall', 'replay', ...REMINDER_KINDS];
/** Reminders go only while this many of the day's limit are unused, so sign-in links always have room. */
export const KEEP_FREE = 20;
/** Resend's free plan: 100 a day (#resend-pro would lift it). */
export const dayLimit = (env = process.env) => Math.max(0, Number(env.EMAIL_DAY_LIMIT ?? 100) || 0);

export type Sent = { ok: true; id: string } | { ok: false; limit: boolean; retry: boolean; retryAfterMs?: number; error: string };
export type Sender = (m: { to: string; subject: string; text: string; headers?: Record<string, string> }) => Promise<Sent>;

/** Resend's docs (Dec 1): "The default maximum rate limit is 10 requests per second per team." */
export const perSecond = (env = process.env) => Math.max(1, Number(env.EMAIL_PER_SECOND ?? 10) || 10);
/** The waits before each try again, when Resend doesn't give a Retry-After. After the last, it's failed. */
export const RETRY_WAITS_MS = [5_000, 30_000, 120_000, 600_000];

/** Retry-After in seconds or as an HTTP date, as milliseconds from now; null if it's missing or unreadable. */
export function retryAfterMs(v: string | null | undefined, now = Date.now()): number | null {
  if (!v) return null;
  const t = v.trim();
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 1000);
  const d = Date.parse(t);
  return Number.isNaN(d) ? null : Math.max(0, d - now);
}

/** Resend's REST API: one email. A 429 that says the quota is used is the limit; a 429 otherwise, a 5xx or no answer is tried again. */
export function resendSender(key: string, fetcher: typeof fetch = fetch): Sender {
  return async ({ to, subject, text, headers }) => {
    const r = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: SENDER, reply_to: REPLY_TO, to: [to], subject, text, ...(headers ? { headers } : {}) }),
    }).catch((e: Error) => ({ ok: false, status: 0, text: async () => e.message }) as unknown as Response);
    const body = await r.text().catch(() => '');
    if (r.ok) {
      try { return { ok: true, id: String((JSON.parse(body) as { id?: string }).id ?? '') }; } catch { return { ok: true, id: '' }; }
    }
    const limit = r.status === 429 && /quota/i.test(body);
    const retry = !limit && (r.status === 0 || r.status === 429 || r.status >= 500);
    const after = retry ? retryAfterMs(r.headers?.get?.('retry-after')) : null;
    return { ok: false, limit, retry, ...(after != null ? { retryAfterMs: after } : {}), error: `${r.status} ${body.slice(0, 200)}` };
  };
}

export const startOfUtcDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Whether the limit was reached in this UTC day. */
async function limitHit(db: Db, now: Date) {
  const day = startOfUtcDay(now);
  const [r] = await db.execute<{ n: number }>(sql`select count(*)::int as n from events where kind = 'email_limit'
    and at >= ${day.toISOString()} and at < ${new Date(day.getTime() + 86_400_000).toISOString()}`);
  return r.n > 0;
}

/** Queues one email. `sendAfter` lets a read-out's wait for her phone to say it showed it. */
/** One email in the queue: to a lifter, or (5.13's "no account" email only) to an address with no account. */
export async function queueEmail(db: Db, e: ({ lifterId: string; toEmail?: undefined } | { lifterId?: undefined; toEmail: string }) & { kind: EmailKind; subject: string; body: string; readoutId?: string | null; sendAfter?: Date }) {
  const [row] = await db.insert(emails).values({ ...e, lifterId: e.lifterId ?? null, toEmail: e.toEmail ?? null, readoutId: e.readoutId ?? null, sendAfter: e.sendAfter ?? new Date() }).returning({ id: emails.id });
  return row.id;
}

/** Sent so far today, and waiting now (due) but not sent. */
export async function emailDay(db: Db, now = new Date()) {
  const day = startOfUtcDay(now).toISOString();
  const [r] = await db.execute<{ sent: number; waiting: number }>(sql`
    select (select count(*)::int from emails where status = 'sent' and sent_at >= ${day}) as sent,
           (select count(*)::int from emails where status = 'waiting' and send_after <= ${now.toISOString()}) as waiting`);
  return r;
}

/** /ops's line under ERRORS (5.39), or null while under the limit. */
export async function emailLimitLine(db: Db, now = new Date(), env = process.env): Promise<string | null> {
  const { sent, waiting } = await emailDay(db, now);
  if (sent < dayLimit(env) && !(await limitHit(db, now))) return null;
  return `Email limit reached today · ${waiting.toLocaleString('en-US')} not sent`;
}

/** /ops's "Emails that failed · <n>" (The Playner, Dec 1): every email marked failed. */
export async function emailsFailed(db: Db) {
  const [r] = await db.execute<{ n: number }>(sql`select count(*)::int as n from emails where status = 'failed'`);
  return r.n;
}

export type MailResult = { sent: number; noKey: number; failed: number; retrying: number; limited: boolean };
export type Pacing = { sleep?: (ms: number) => Promise<void>; clock?: () => number };

let lastSendAt = 0;
/** Waits so that sends start at most `perSecond` a second, across passes. */
async function pace(env: NodeJS.ProcessEnv, p: Pacing) {
  const clock = p.clock ?? Date.now;
  const gap = 1000 / perSecond(env);
  const wait = lastSendAt + gap - clock();
  if (wait > 0) await (p.sleep ?? (ms => new Promise(res => setTimeout(res, ms))))(wait);
  lastSendAt = clock();
}

/**
 * One pass: the due emails, in kind order then oldest first, each claimed with SKIP LOCKED so two
 * web instances never send one twice. Stops at the day's limit (ours, or Resend's 429).
 */
export async function sendDue(db: Db, send: Sender | null, now = new Date(), env = process.env, most = 20, pacing: Pacing = {}): Promise<MailResult> {
  const out: MailResult = { sent: 0, noKey: 0, failed: 0, retrying: 0, limited: false };
  const limit = dayLimit(env);
  const day = startOfUtcDay(now);
  // Resend said stop earlier today: nothing more until tomorrow
  if (send && (await limitHit(db, now))) return { ...out, limited: true };
  // a session reminder still waiting when its day ends, or live-in-an-hour at 8 pm: dropped, never sent late
  await db.execute(sql`update emails set status = 'dropped', error = 'past its time'
    where status = 'waiting' and drop_after is not null and drop_after < ${now.toISOString()}`);
  for (let i = 0; i < most; i++) {
    const stop = await db.transaction(async tx => {
      const [{ sent }] = await tx.execute<{ sent: number }>(sql`select count(*)::int as sent from emails where status = 'sent' and sent_at >= ${day.toISOString()}`);
      const [row] = await tx.execute<{ id: string; kind: EmailKind; subject: string; body: string; email: string | null; tries: number; lifter_id: string | null }>(sql`
        select e.id, e.kind, e.subject, e.body, coalesce(e.to_email, l.email) as email, e.tries, e.lifter_id
        from emails e left join lifters l on l.id = e.lifter_id
        where e.status = 'waiting' and e.send_after <= ${now.toISOString()}
          and (e.retry_at is null or e.retry_at <= ${now.toISOString()})
        order by array_position(${sql.raw(`array[${KIND_ORDER.map(k => `'${k}'`).join(',')}]`)}::text[], e.kind), e.send_after, e.created_at
        limit 1 for update of e skip locked`);
      if (!row) return true;
      if (!row.email) {
        await tx.update(emails).set({ status: 'failed', error: 'no address' }).where(sql`id = ${row.id}`);
        out.failed++;
        return false;
      }
      if (!send) {
        console.log(JSON.stringify({ msg: 'email not sent: no RESEND_API_KEY', kind: row.kind, subject: row.subject, email_id: row.id }));
        await tx.update(emails).set({ status: 'no_key', ...(wouldHaveSentOn(env) ? {} : { body: scrubLinks(row.body) }) }).where(sql`id = ${row.id}`);
        out.noKey++;
        return false;
      }
      if (sent >= limit) { out.limited = true; return true; }
      // reminders come last in the order: once only 20 are left, they wait (and the rest after them)
      if (REMINDER_KINDS.includes(row.kind) && sent >= limit - KEEP_FREE) return true;
      await pace(env, pacing);
      const headers = row.kind === 'session_today' && row.lifter_id ? unsubscribeHeaders(row.lifter_id, env, now.getTime()) : undefined;
      const r = await send({ to: row.email, subject: row.subject, text: row.body, ...(headers ? { headers } : {}) });
      if (r.ok) {
        await tx.update(emails).set({ status: 'sent', sentAt: now, providerId: r.id || null, body: scrubLinks(row.body) }).where(sql`id = ${row.id}`);
        out.sent++;
        return false;
      }
      if (r.limit) { out.limited = true; return true; }
      if (r.retry && row.tries < RETRY_WAITS_MS.length) {
        // Resend is busy or down: this one waits in its place, and the pass stops until the next tick
        const wait = r.retryAfterMs ?? RETRY_WAITS_MS[row.tries];
        await tx.update(emails).set({ tries: row.tries + 1, retryAt: new Date(now.getTime() + wait), error: r.error }).where(sql`id = ${row.id}`);
        console.log(JSON.stringify({ msg: 'email will be tried again', kind: row.kind, email_id: row.id, try: row.tries + 1, wait_ms: wait, error: r.error }));
        out.retrying++;
        return true;
      }
      await tx.update(emails).set({ status: 'failed', error: r.error, tries: row.tries + (r.retry ? 1 : 0), retryAt: null, body: scrubLinks(row.body) }).where(sql`id = ${row.id}`);
      console.log(JSON.stringify({ msg: 'email failed', kind: row.kind, email_id: row.id, error: r.error }));
      out.failed++;
      return false;
    });
    if (stop) break;
  }
  if (out.limited) {
    if (!(await limitHit(db, now))) {
      await db.insert(events).values({ kind: 'email_limit', detail: { limit }, at: now });
      console.log(JSON.stringify({ msg: 'email limit reached today', limit }));
    }
  }
  return out;
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Every 5 s, once per process (instrumentation-node.ts). A read-out's email is due 50 s after it, so it goes within the minute. */
export function startMailer(db: Db, everyMs = 5000, env = process.env) {
  if (timer) return;
  const send = env.RESEND_API_KEY ? resendSender(env.RESEND_API_KEY) : null;
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const r = await sendDue(db, send, new Date(), env);
      if (r.sent || r.failed || r.retrying) console.log(JSON.stringify({ msg: 'mail', ...r }));
    } catch (e) {
      console.log(JSON.stringify({ msg: 'mail error', error: (e as Error).message }));
    } finally {
      busy = false;
    }
  }, everyMs);
  timer.unref?.();
}
