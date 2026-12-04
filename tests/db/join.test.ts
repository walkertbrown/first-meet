// Joining against Postgres (plan 5.9–5.14, phase 6): the unpaid row, activation once from either the
// webhook or /welcome, an email that already has an account, the refund and its one MONEY row,
// flights of 10, and sign-in links that work for 15 minutes, once.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { checkouts, emails, emailTokens, events, flights, lifters, meets } from '../../web/db/schema';
import { accountFor, LINKS_PER_HOUR, redeemLink, requestLink } from '../../web/lib/auth';
import { completeCheckout } from '../../web/lib/checkout';
import { activateCheckout, FLIGHT_SIZE, pendingRow, refundFailures, refundRows, saveAbout, welcomeData, type About } from '../../web/lib/join';
import type { CheckoutSession, StripeApi } from '../../web/lib/stripe';
import { freshDb, URL_ } from './setup';

const NOW = new Date('2026-12-02T15:00:00Z'); // a Wednesday: the Winter block starts Monday Dec 7
const ORIGIN = 'https://first-meet.test';

describe.skipIf(!URL_)('joining', () => {
  let db: Db, drop: () => Promise<void>;
  let winter: string;
  beforeAll(async () => {
    ({ db, drop } = await freshDb(6));
    const [m] = await db.insert(meets).values({
      slug: 'winter-2027', name: 'Winter 2027', kind: 'real', blockStartsOn: '2026-12-07',
      opensAt: new Date('2027-02-26T23:00:00Z'), closesAt: new Date('2027-02-28T03:00:00Z'),
    }).returning();
    winter = m.id;
  });
  afterAll(async () => drop?.());

  let n = 0;
  const about = (email: string, cardName = `Lifter ${++n}`): About => ({
    cardName, sayIt: '', birthYear: 1962, hometown: '', whyLine: '', email, units: 'lb', barWeight: 45, homeWeights: [],
  });
  const pending = (email: string, d: 'barbell' | 'home' = 'barbell', cardName?: string) => saveAbout(db, { m: winter, d, exp: 0 }, about(email, cardName), 2027);
  const session = (id: string, pendingId: string, plan = 'block', pi: string | null = `pi_${id}`): CheckoutSession =>
    ({ id, status: 'complete', payment_status: 'paid', client_reference_id: pendingId, payment_intent: pi, metadata: { plan, pending_id: pendingId } });

  class FakeStripe implements StripeApi {
    refunds: string[] = [];
    fail = false;
    async createCheckout() { return { id: 'cs_x', url: 'https://checkout.stripe.test/x' }; }
    async getCheckout() { return null; }
    async refund({ sessionId }: { paymentIntent: string; sessionId: string }) {
      if (this.fail) return { ok: false as const, error: '402 card_declined' };
      this.refunds.push(sessionId);
      return { ok: true as const, refundId: `re_${sessionId}` }; // idempotent per session, as Stripe's key makes it
    }
  }
  let api: FakeStripe;
  beforeEach(() => { api = new FakeStripe(); });

  it('an unpaid row is not an account: no email, and /signin sends "Join at"', async () => {
    const id = await pending('nora@first-meet.invalid');
    const [row] = await db.select().from(lifters).where(eq(lifters.id, id));
    expect(row).toMatchObject({ email: null, joinEmail: 'nora@first-meet.invalid', joinedAt: null, ageGroup: '60–69' });
    expect(await accountFor(db, 'nora@first-meet.invalid')).toBeNull();
    expect(await requestLink(db, 'Nora@first-meet.invalid', ORIGIN, NOW)).toBe(true);
    const [mail] = await db.select().from(emails).where(eq(emails.toEmail, 'nora@first-meet.invalid'));
    expect(mail.body).toBe(`Someone asked to sign in to First Meet with this email, but there’s no account. Join at ${ORIGIN}/join.`);
    expect(mail.lifterId).toBeNull();
    expect(await db.select().from(emailTokens).where(eq(emailTokens.email, 'nora@first-meet.invalid'))).toHaveLength(0);
  });

  it('going back to step 2 updates the same unpaid row', async () => {
    const p = await pending('edit@first-meet.invalid');
    const again = await saveAbout(db, { m: winter, d: 'barbell', p, exp: 0 }, about('edit2@first-meet.invalid', 'Edited'), 2027);
    expect(again).toBe(p);
    expect((await pendingRow(db, { m: winter, d: 'barbell', p, exp: 0 }))?.cardName).toBe('Edited');
  });

  it('a paid Checkout Session activates her once, whether the webhook or /welcome comes first', async () => {
    const p = await pending('ana@first-meet.invalid', 'barbell', 'Ana M.');
    const cs = session('cs_ana', p);
    const [a, b] = await Promise.all([completeCheckout(db, api, cs, ORIGIN, NOW), completeCheckout(db, api, cs, ORIGIN, NOW)]);
    expect([a!.first, b!.first].sort()).toEqual([false, true]);
    expect(a!.lifterId).toBe(p);
    const [l] = await db.select().from(lifters).where(eq(lifters.id, p));
    expect(l).toMatchObject({ email: 'ana@first-meet.invalid', joinEmail: null, meetId: winter, blockStart: '2026-12-07', paidMeetIds: [winter] });
    expect(l.flightId).toBeTruthy();
    expect(l.cornerToken).toBeTruthy();
    // the welcome email is the sign-in email (approved Dec 1), sent once
    const mail = await db.select().from(emails).where(eq(emails.lifterId, p));
    expect(mail).toHaveLength(1);
    expect(mail[0].subject).toBe('Your First Meet sign-in link');
    expect(mail[0].body).toMatch(new RegExp(`^Tap to sign in: ${ORIGIN}/signin/link\\?t=[\\w-]+\\. It works for 15 minutes, once\\.`));
    expect(await db.select().from(checkouts).where(eq(checkouts.sessionId, 'cs_ana'))).toHaveLength(1);
    expect(api.refunds).toEqual([]);
    const w = await welcomeData(db, p, NOW);
    expect(w).toMatchObject({ firstSession: '2026-12-07', sessionToday: false, alreadyIn: false });
    expect(w!.mates.map(m => m.firstName)).toContain('Ana');
  });

  it('an unpaid or unknown session activates nothing', async () => {
    const p = await pending('unpaid@first-meet.invalid');
    expect(await completeCheckout(db, api, { ...session('cs_unpaid', p), payment_status: 'unpaid' }, ORIGIN, NOW)).toBeNull();
    expect(await completeCheckout(db, api, session('cs_nobody', '00000000-0000-0000-0000-000000000000'), ORIGIN, NOW)).toBeNull();
    expect((await pendingRow(db, { m: winter, d: 'barbell', p, exp: 0 }))?.id).toBe(p);
  });

  it('the season pass: a year on, no paid meet', async () => {
    const p = await pending('season@first-meet.invalid');
    await completeCheckout(db, api, session('cs_season', p, 'season'), ORIGIN, NOW);
    const [l] = await db.select().from(lifters).where(eq(lifters.id, p));
    expect(l).toMatchObject({ seasonPassUntil: '2027-12-02', paidMeetIds: [] });
  });

  it('item 1’s Done: an existing account joins again, keeps its card, and paying a second time is refunded with one MONEY row', async () => {
    // an account with no paid meet (its last meet over)
    const [old] = await db.insert(lifters).values({
      cardName: 'Dana R.', email: 'dana@first-meet.invalid', division: 'home', units: 'kg', birthYear: 1958, ageGroup: '60–69', joinedAt: new Date('2026-06-01'),
    }).returning();
    const p1 = await pending('Dana@First-Meet.invalid', 'barbell', 'Someone Else');
    const a = await completeCheckout(db, api, session('cs_dana1', p1), ORIGIN, NOW);
    expect(a).toMatchObject({ lifterId: old.id, alreadyIn: false });
    const [l] = await db.select().from(lifters).where(eq(lifters.id, old.id));
    expect(l).toMatchObject({ paidMeetIds: [winter], cardName: 'Dana R.', division: 'home', units: 'kg', meetId: winter });
    expect(await db.select().from(lifters).where(eq(lifters.id, p1))).toHaveLength(0);
    expect(await db.select().from(lifters).where(and(eq(lifters.joinEmail, 'dana@first-meet.invalid'), isNull(lifters.email)))).toHaveLength(0);
    expect((await welcomeData(db, old.id, NOW))!.lifter.cardName).toBe('Dana R.');
    expect(api.refunds).toEqual([]);

    // the same email again, now with the meet: refunded, the line on Welcome, one MONEY row even if both paths refund
    // a minute later, so her latest checkout is this one (both are stamped with the time they're made)
    const p2 = await pending('dana@first-meet.invalid');
    const cs = session('cs_dana2', p2);
    const LATER = new Date(NOW.getTime() + 60_000);
    await Promise.all([completeCheckout(db, api, cs, ORIGIN, LATER), completeCheckout(db, api, cs, ORIGIN, LATER)]);
    await completeCheckout(db, api, cs, ORIGIN, LATER);
    const [after] = await db.select().from(lifters).where(eq(lifters.id, old.id));
    expect(after.paidMeetIds).toEqual([winter]);
    expect(await db.select().from(lifters).where(eq(lifters.id, p2))).toHaveLength(0);
    expect((await welcomeData(db, old.id, LATER))!.alreadyIn).toBe(true);
    expect((await welcomeData(db, old.id, new Date(LATER.getTime() + 2 * 86_400_000)))!.alreadyIn).toBe(false);
    const rows = (await refundRows(db)).filter(r => r.refund_id === 're_cs_dana2');
    expect(rows).toHaveLength(1);
    expect(rows[0].card_name).toBe('Dana R.');
  });

  it('a season pass that covers the meet counts as already in; a refund Stripe refuses goes under ERRORS, not MONEY', async () => {
    await db.insert(lifters).values({ cardName: 'Sue K.', email: 'sue@first-meet.invalid', division: 'barbell', seasonPassUntil: '2027-06-01', joinedAt: new Date('2026-06-01') });
    const p = await pending('sue@first-meet.invalid');
    api.fail = true;
    const before = await refundFailures(db);
    const a = await completeCheckout(db, api, session('cs_sue', p), ORIGIN, NOW);
    expect(a).toMatchObject({ alreadyIn: true, refundedAt: null });
    expect(await refundFailures(db)).toBe(before + 1);
    expect((await refundRows(db)).filter(r => r.refund_id === 're_cs_sue')).toHaveLength(0);
    // the next call (Stripe's webhook retry) refunds, and MONEY gets its row
    api.fail = false;
    await completeCheckout(db, api, session('cs_sue', p), ORIGIN, NOW);
    expect((await refundRows(db)).filter(r => r.refund_id === 're_cs_sue')).toHaveLength(1);
  });

  it('flights fill to 10, then the next is numbered after the meet’s last', async () => {
    const ids: string[] = [];
    for (let i = 0; i < FLIGHT_SIZE + 2; i++) {
      const p = await pending(`f${i}@first-meet.invalid`, 'home');
      const a = await activateCheckout(db, { sessionId: `cs_f${i}`, pendingId: p, plan: 'block', paymentIntent: null }, undefined, NOW);
      ids.push(a!.lifterId);
    }
    // Dana (above) is already in the first Home flight, so it takes 9 of these, and the next takes 3
    const theirs = await db.selectDistinct({ flightId: lifters.flightId }).from(lifters).where(sql`${lifters.id} in ${ids}`);
    const sizes = await Promise.all(theirs.map(async f => (await db.select().from(lifters).where(eq(lifters.flightId, f.flightId!))).length));
    expect(sizes.sort((a, b) => b - a)).toEqual([10, 3]);
    const fl = await db.select().from(flights).where(eq(flights.meetId, winter));
    expect(new Set(fl.map(f => f.number)).size).toBe(fl.length);
  });

  it('a sign-in link works for 15 minutes, once, and only its hash is kept', async () => {
    const [l] = await db.insert(lifters).values({ cardName: 'Kim', email: 'kim@first-meet.invalid', division: 'barbell', joinedAt: NOW }).returning();
    await requestLink(db, ' KIM@first-meet.invalid ', ORIGIN, NOW);
    const [mail] = await db.select().from(emails).where(eq(emails.lifterId, l.id));
    const token = /t=([\w-]+)/.exec(mail.body)![1];
    const [stored] = await db.select().from(emailTokens).where(eq(emailTokens.email, 'kim@first-meet.invalid'));
    expect(stored.tokenHash).not.toBe(token);
    expect(await redeemLink(db, token, new Date(NOW.getTime() + 16 * 60_000))).toBeNull(); // too late
    expect(await redeemLink(db, token, new Date(NOW.getTime() + 14 * 60_000))).toBe(l.id);
    expect(await redeemLink(db, token, new Date(NOW.getTime() + 14 * 60_000))).toBeNull(); // used
    expect(await redeemLink(db, 'not-a-token', NOW)).toBeNull();
  });

  it(`at most ${LINKS_PER_HOUR} sign-in emails an hour to one address`, async () => {
    // the count is of emails queued in the last hour by the database's clock
    for (let i = 0; i < LINKS_PER_HOUR + 3; i++) await requestLink(db, 'busy@first-meet.invalid', ORIGIN, new Date());
    expect(await db.select().from(emails).where(eq(emails.toEmail, 'busy@first-meet.invalid'))).toHaveLength(LINKS_PER_HOUR);
    expect(await requestLink(db, 'not an email', ORIGIN, NOW)).toBe(false);
  });

  it('every activation leaves a joined event', async () => {
    const e = await db.select().from(events).where(eq(events.kind, 'joined'));
    expect(e.length).toBeGreaterThan(10);
  });
});
