// Email under the day's limit (The Playner, Nov 28): sign-in links, then "Soo just read your name",
// then the roll call's, then the replay's; at the limit, /ops says so and nothing more goes that day.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { emails, lifters, meets, readouts } from '../../web/db/schema';
import { emailLimitLine, emailsFailed, queueEmail, resendSender, retryAfterMs, RETRY_WAITS_MS, scrubLinks, sendDue, type Sender } from '../../web/lib/email';
import { loggedEmails, loggedEmailLine, wouldHaveSentOn } from '../../web/lib/would-have-sent';
import { readoutsSeen, recordReadout, recentReadouts } from '../../web/lib/host-data';
import { freshDb, URL_ } from './setup';

describe.skipIf(!URL_)('the email limit', () => {
  let db: Db, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(4)); });
  afterAll(async () => drop?.());

  async function her(n: string) {
    const [l] = await db.insert(lifters).values({ cardName: n, email: `${n.toLowerCase()}@first-meet.invalid`, division: 'barbell' }).returning();
    return l;
  }

  it('sends in kind order up to the limit, says so on /ops, and sends nothing more that day', async () => {
    const l = await her('Ana');
    const env = { EMAIL_DAY_LIMIT: '3' } as NodeJS.ProcessEnv;
    const at = new Date('2027-02-27T01:00:00Z');
    // queued last-first, so only the kind order can put them right
    for (const kind of ['replay', 'rollcall', 'rollcall', 'read', 'signin'] as const) {
      await queueEmail(db, { lifterId: l.id, kind, subject: kind, body: kind, sendAfter: new Date(at.getTime() - 1000) });
    }
    const out: string[] = [];
    const send: Sender = async m => { out.push(m.subject); return { ok: true, id: `re_${out.length}` }; };
    expect(await emailLimitLine(db, at, env)).toBeNull();
    const r = await sendDue(db, send, at, env);
    expect(out).toEqual(['signin', 'read', 'rollcall']);
    expect(r).toMatchObject({ sent: 3, limited: true });
    expect(await emailLimitLine(db, at, env)).toBe('Email limit reached today · 2 not sent');
    // later the same day: nothing
    await sendDue(db, send, new Date(at.getTime() + 3_600_000), env);
    expect(out).toHaveLength(3);
    // the next UTC day: the rest go, oldest kind first
    await sendDue(db, send, new Date('2027-02-28T00:00:05Z'), env);
    expect(out).toEqual(['signin', 'read', 'rollcall', 'rollcall', 'replay']);
  });

  it('every email names a Reply-To that reaches the team (item 127): the sending subdomain has no MX', async () => {
    let sent: Record<string, unknown> = {};
    const fetcher = (async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return new Response('{"id":"re_1"}', { status: 200 }); }) as unknown as typeof fetch;
    expect(await resendSender('re_test', fetcher)({ to: 'a@first-meet.invalid', subject: 's', text: 't' })).toMatchObject({ ok: true });
    expect(sent).toMatchObject({ from: 'First Meet <meet@mail.bananafest-destiny.com>', reply_to: 'First Meet <meet@bananafest-destiny.com>' });
  });

  it("stops for the day when Resend’s quota is used, before our own count", async () => {
    const l = await her('Bea');
    const at = new Date('2027-03-05T12:00:00Z');
    await queueEmail(db, { lifterId: l.id, kind: 'read', subject: 'a', body: 'a', sendAfter: at });
    await queueEmail(db, { lifterId: l.id, kind: 'read', subject: 'b', body: 'b', sendAfter: at });
    let calls = 0;
    const fetcher = (async () => { calls++; return new Response('{"name":"daily_quota_exceeded","message":"You have reached your daily email sending quota."}', { status: 429 }); }) as typeof fetch;
    const r = await sendDue(db, resendSender('re_test', fetcher), at, {} as NodeJS.ProcessEnv);
    expect(r).toMatchObject({ sent: 0, limited: true });
    expect(calls).toBe(1);
    expect(await emailLimitLine(db, at, {} as NodeJS.ProcessEnv)).toBe('Email limit reached today · 2 not sent');
    await sendDue(db, resendSender('re_test', fetcher), new Date(at.getTime() + 60_000), {} as NodeJS.ProcessEnv);
    expect(calls).toBe(1);
  });

  it("a 429 for going too fast, a 5xx or no answer is tried again after 5 s, 30 s, 2 min and 10 min, in its place; then it’s failed (The Playner, Dec 1)", async () => {
    const l = await her('Dot');
    const t0 = new Date('2027-04-01T12:00:00Z');
    // sign-in links, so they come before anything an earlier test left waiting
    const first = await queueEmail(db, { lifterId: l.id, kind: 'signin', subject: 'first', body: 'x', sendAfter: t0 });
    const second = await queueEmail(db, { lifterId: l.id, kind: 'signin', subject: 'second', body: 'x', sendAfter: new Date(t0.getTime() + 1) });
    const answers: (() => Response)[] = [
      () => new Response('{"name":"rate_limit_exceeded"}', { status: 429 }),
      () => new Response('bad gateway', { status: 502 }),
    ];
    const tried: string[] = [];
    let fail = true;
    const fetcher = (async (_u: string, init: RequestInit) => {
      tried.push(JSON.parse(String(init.body)).subject);
      if (!fail) return new Response('{"id":"re_ok"}', { status: 200 });
      const a = answers.shift();
      if (a) return a();
      throw new Error('ECONNRESET');
    }) as typeof fetch;
    const send = resendSender('re_test', fetcher);
    const env = {} as NodeJS.ProcessEnv;
    const row = async (id: string) => (await db.select().from(emails).where(eq(emails.id, id)))[0];
    // each failure waits, and the pass stops; at each retry time she's first again (send_after doesn't
    // move), so the second email stays behind her
    let at = t0;
    for (const [i, wait] of RETRY_WAITS_MS.entries()) {
      const r = await sendDue(db, send, at, env);
      expect(r).toMatchObject({ sent: 0, failed: 0, retrying: 1 });
      const e = await row(first);
      expect(e).toMatchObject({ status: 'waiting', tries: i + 1 });
      expect(e.retryAt!.getTime() - at.getTime()).toBe(wait);
      at = new Date(e.retryAt!.getTime());
    }
    expect(tried).toEqual(['first', 'first', 'first', 'first']);
    // the fifth failure: failed and counted on /ops; the pass goes on to the second, which now waits its 5 s
    const r5 = await sendDue(db, send, at, env);
    expect(r5).toMatchObject({ failed: 1, retrying: 1 });
    expect((await row(first)).status).toBe('failed');
    expect(await emailsFailed(db)).toBeGreaterThanOrEqual(1);
    fail = false;
    await sendDue(db, send, new Date(at.getTime() + 5000), env);
    expect((await row(second)).status).toBe('sent');
  });

  it('Retry-After is used when Resend gives it; any other 4xx fails at once', async () => {
    expect(retryAfterMs('7')).toBe(7000);
    expect(retryAfterMs(new Date(Date.now() + 60_000).toUTCString(), Date.now())).toBeGreaterThan(58_000);
    expect(retryAfterMs('soon')).toBeNull();
    const l = await her('Eda');
    const t0 = new Date('2027-04-05T12:00:00Z');
    const a = await queueEmail(db, { lifterId: l.id, kind: 'signin', subject: 'a', body: 'x', sendAfter: t0 });
    const slow = (async () => new Response('{"name":"rate_limit_exceeded"}', { status: 429, headers: { 'retry-after': '3' } })) as typeof fetch;
    await sendDue(db, resendSender('re_test', slow), t0, {} as NodeJS.ProcessEnv);
    const [e] = await db.select().from(emails).where(eq(emails.id, a));
    expect(e.retryAt!.getTime() - t0.getTime()).toBe(3000);
    const t1 = new Date(t0.getTime() + 3000);
    const bad = (async () => new Response('{"name":"validation_error"}', { status: 422 })) as typeof fetch;
    const r = await sendDue(db, resendSender('re_test', bad), t1, {} as NodeJS.ProcessEnv);
    expect(r).toMatchObject({ failed: 1, retrying: 0 });
    const [f] = await db.select().from(emails).where(eq(emails.id, a));
    expect(f.status).toBe('failed');
  });

  it("sends are paced under Resend’s 10 a second", async () => {
    const l = await her('Fay');
    const t0 = new Date('2027-04-10T12:00:00Z');
    for (let i = 0; i < 5; i++) await queueEmail(db, { lifterId: l.id, kind: 'rollcall', subject: `r${i}`, body: 'x', sendAfter: t0 });
    let clock = 1_000_000;
    const starts: number[] = [];
    const send: Sender = async () => { starts.push(clock); clock += 20; return { ok: true, id: 're' }; };
    const r = await sendDue(db, send, t0, {} as NodeJS.ProcessEnv, 20, { clock: () => clock, sleep: async ms => { clock += ms; } });
    expect(r.sent).toBe(5);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(100);
  });

  it('with no key, logs and marks each one, and sends nothing', async () => {
    const l = await her('Cleo');
    const at = new Date('2027-03-10T12:00:00Z');
    const id = await queueEmail(db, { lifterId: l.id, kind: 'read', subject: 'c', body: 'c', sendAfter: at });
    const r = await sendDue(db, null, at, {} as NodeJS.ProcessEnv);
    expect(r.noKey).toBeGreaterThanOrEqual(1);
    const [e] = await db.select().from(emails).where(eq(emails.id, id));
    expect(e.status).toBe('no_key');
  });

  // "Emails it would have sent" (3.1): a working sign-in link is kept only on staging while nothing can be sent
  it('takes the token out of a sent sign-in link; with no key it keeps it on staging only, for the list', async () => {
    const l = await her('Gia');
    const at = new Date('2027-03-11T12:00:00Z');
    const link = 'https://first-meet-web-staging.onrender.com/signin/link?t=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
    const body = `Tap to sign in:\n${link}\nIt works for 15 minutes.`;
    const sentId = await queueEmail(db, { lifterId: l.id, kind: 'signin', subject: 'Your sign-in link', body, sendAfter: at });
    let got = '';
    await sendDue(db, async m => { got = m.text; return { ok: true, id: 're_gia' }; }, at, {} as NodeJS.ProcessEnv);
    expect(got).toContain(link);
    const [sent] = await db.select().from(emails).where(eq(emails.id, sentId));
    expect(sent.body).not.toContain('abcdefghijklmnop');
    expect(sent.body).toContain('/signin/link?t=sent');

    const prod = { STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web' } as NodeJS.ProcessEnv;
    const staging = { STAGING_TEST_SIGNIN: 'on', RENDER_SERVICE_NAME: 'first-meet-web-staging' } as NodeJS.ProcessEnv;
    expect(wouldHaveSentOn(prod)).toBe(false);
    expect(wouldHaveSentOn(staging)).toBe(true);
    expect(wouldHaveSentOn({ ...staging, RESEND_API_KEY: 're_x' })).toBe(false);
    const prodId = await queueEmail(db, { lifterId: l.id, kind: 'signin', subject: 'prod', body, sendAfter: at });
    await sendDue(db, null, at, prod);
    expect((await db.select().from(emails).where(eq(emails.id, prodId)))[0].body).not.toContain('abcdefghijklmnop');
    const stgId = await queueEmail(db, { lifterId: l.id, kind: 'signin', subject: 'staging', body, sendAfter: at });
    await sendDue(db, null, at, staging);
    expect((await db.select().from(emails).where(eq(emails.id, stgId)))[0].body).toContain(link);

    // the list: logged ones only, newest first, at most 20, with "<to> · <subject> · <time>"
    const list = await loggedEmails(db);
    expect(list.length).toBeLessThanOrEqual(20);
    expect(list.every(e => e.id !== sentId)).toBe(true);
    for (let i = 1; i < list.length; i++) expect(list[i - 1].at.getTime()).toBeGreaterThanOrEqual(list[i].at.getTime());
    const mine = list.find(e => e.id === stgId)!;
    expect(mine.to).toBe('gia@first-meet.invalid');
    expect(loggedEmailLine({ ...mine, at: new Date('2027-03-11T17:05:00Z') })).toMatch(/^gia@first-meet\.invalid · staging · Mar 11, 12:05\sPM$/);
    expect(scrubLinks('no link here')).toBe('no link here');
  });
});

describe.skipIf(!URL_)('a read-out (5.29)', () => {
  let db: Db, drop: () => Promise<void>;
  beforeAll(async () => { ({ db, drop } = await freshDb(4)); });
  afterAll(async () => drop?.());

  it('queues her email 50 s on; her phone showing it first stops it', async () => {
    const [m] = await db.insert(meets).values({ slug: 'feb', name: 'Feb', kind: 'real', status: 'open', streamStartedAt: new Date('2027-02-27T01:00:00Z') }).returning();
    const [l] = await db.insert(lifters).values({ cardName: 'Dee', email: 'dee@first-meet.invalid', division: 'barbell', meetId: m.id }).returning();
    const now = new Date('2027-02-27T02:04:00Z');
    const r = await recordReadout(db, { meet: m, lifterId: l.id, kind: 'read' }, now);
    expect(r.streamOffsetS).toBe(3840);
    const [e] = await db.select().from(emails).where(eq(emails.readoutId, r.id));
    expect(e).toMatchObject({ kind: 'read', subject: 'Soo just read your name', status: 'waiting' });
    expect(e.body).toContain('Soo read your name at 9:04 pm Eastern. Watch the moment: ');
    expect(e.body).toContain(`/moment/${r.id}`);
    expect(e.sendAfter.getTime() - now.getTime()).toBe(50_000);
    expect(await recentReadouts(db, l.id, new Date(now.getTime() + 5000))).toMatchObject([{ id: r.id, kind: 'read', demo: false, name: 'Dee' }]);
    // someone else can't stop it
    const [other] = await db.insert(lifters).values({ cardName: 'Eve', division: 'barbell' }).returning();
    expect(await readoutsSeen(db, other.id, [r.id])).toBe(0);
    expect(await readoutsSeen(db, l.id, [r.id])).toBe(1);
    const [after] = await db.select().from(emails).where(eq(emails.readoutId, r.id));
    expect(after.status).toBe('seen');
    expect(await sendDue(db, async () => { throw new Error('sent'); }, new Date(now.getTime() + 60_000), {} as NodeJS.ProcessEnv)).toMatchObject({ sent: 0 });
  });

  it('a demo read-out is her phone’s only', async () => {
    const [m] = await db.insert(meets).values({ slug: 'demo', name: 'Demo meet', kind: 'demo', status: 'open' }).returning();
    const [l] = await db.insert(lifters).values({ cardName: 'Demo lifter', division: 'barbell', isDemo: true, meetId: m.id }).returning();
    const r = await recordReadout(db, { meet: m, lifterId: l.id, kind: 'rollcall' });
    expect(await db.select().from(emails).where(eq(emails.readoutId, r.id))).toHaveLength(0);
    expect((await db.select().from(readouts).where(eq(readouts.id, r.id)))[0].streamOffsetS).toBeNull();
    expect(await recentReadouts(db, l.id)).toMatchObject([{ demo: true, watch: null }]);
  });
});
