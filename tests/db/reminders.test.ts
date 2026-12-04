// Piece 20's reminders (phase 8; The Playner, Dec 4), with a fake clock and a small limit: each at its
// Eastern time and only once; after the replay's in the order results, live in an hour, platform open,
// meet week, session today, and only while 20 of the day's limit are unused; a session reminder past its
// day is dropped and counted, never sent late; the unsubscribe link (RFC 8058) only ever turns off the
// session reminders, and carries only on them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../web/db';
import { attempts, emails, flights, lifters, meets, type EmailKind } from '../../web/db/schema';
import { queueEmail, sendDue, type Sender } from '../../web/lib/email';
import { ensureRealMeets } from '../../web/lib/next-block';
import { queueReminders, queueResults, remindersDroppedToday, sampleEmails, sessionReminder } from '../../web/lib/reminders';
import { turnOffReminders, unsubscribeHeaders, unsubscribeLifter, unsubscribeLink } from '../../web/lib/unsubscribe';
import { freshDb, URL_ } from './setup';

const ENV = { SITE_URL: 'https://fm.test', SESSION_SECRET: 'test-secret-for-unsubscribe' } as NodeJS.ProcessEnv;

describe.skipIf(!URL_)('reminders (piece 20)', () => {
  let db: Db, drop: () => Promise<void>;
  let winter: typeof meets.$inferSelect;
  beforeAll(async () => {
    ({ db, drop } = await freshDb(4));
    await ensureRealMeets(db);
    [winter] = await db.select().from(meets).where(eq(meets.slug, 'winter-2027'));
  });
  afterAll(async () => drop?.());

  async function her(extra: Partial<typeof lifters.$inferInsert> = {}) {
    const [f] = await db.insert(flights).values({ meetId: winter.id, division: 'barbell', number: 1, blockStart: '2026-12-07' }).returning();
    const [l] = await db.insert(lifters).values({
      cardName: 'Dana Ruiz', division: 'barbell', units: 'lb', barWeight: 45, meetId: winter.id, flightId: f.id, blockStart: '2026-12-07',
      email: `dana-${randomBytes(4).toString('hex')}@first-meet.invalid`, ...extra,
    }).returning();
    return l;
  }
  const mine = (id: string, kind?: EmailKind) => db.select().from(emails).where(and(eq(emails.lifterId, id), kind ? eq(emails.kind, kind) : undefined));
  const clear = () => db.delete(emails);

  it('"Your session is today": 7 am Eastern on her session days, once; not on a rest day, with reminders off, or for a demo', async () => {
    await clear();
    const l = await her();
    const off = await her({ reminders: false });
    const demo = await her({ isDemo: true });
    // Monday Dec 14 (week 2): 6:59 am Eastern, nothing; 7 am, hers
    await queueReminders(db, new Date('2026-12-14T11:59:00Z'), ENV);
    expect(await mine(l.id)).toHaveLength(0);
    await queueReminders(db, new Date('2026-12-14T12:00:00Z'), ENV);
    await queueReminders(db, new Date('2026-12-14T12:01:00Z'), ENV);
    const [e] = await mine(l.id, 'session_today');
    expect(await mine(l.id)).toHaveLength(1);
    expect(e.subject).toMatch(/^Session A today: \S.*$/);
    expect(e.body).toMatch(/^About \d+ minutes\. Open First Meet: https:\/\/fm\.test\/today\. Turn these off in Settings\.$/);
    expect(e.dropAfter).toEqual(new Date('2026-12-15T05:00:00Z')); // midnight Eastern
    expect(await mine(off.id)).toHaveLength(0);
    expect(await mine(demo.id)).toHaveLength(0);
    // Tuesday is a rest day
    await queueReminders(db, new Date('2026-12-15T13:00:00Z'), ENV);
    expect(await mine(l.id)).toHaveLength(1);
    // week 12: no session reminder
    expect(await sessionReminder(db, l, new Date('2027-02-22T13:00:00Z'), ENV)).toBeNull();
  });

  it('a session reminder still waiting when its day ends is dropped, counted on /ops, and never sent late', async () => {
    await clear();
    const l = await her();
    await queueReminders(db, new Date('2026-12-16T12:00:00Z'), ENV); // Wednesday, 7 am
    expect(await mine(l.id, 'session_today')).toHaveLength(1);
    const out: string[] = [];
    const send: Sender = async m => { out.push(m.subject); return { ok: true, id: `re_${out.length}` }; };
    // the day's limit was all but used (only 20 left): it waits
    const env = { ...ENV, EMAIL_DAY_LIMIT: '20' } as NodeJS.ProcessEnv;
    await sendDue(db, send, new Date('2026-12-16T15:00:00Z'), env);
    expect(out).toHaveLength(0);
    // after midnight Eastern, with room again: dropped, not sent
    const after = new Date('2026-12-17T05:01:00Z');
    await sendDue(db, send, after, ENV);
    expect(out).toHaveLength(0);
    expect((await mine(l.id, 'session_today'))[0].status).toBe('dropped');
    // every lifter's waiting one from that day (the other tests' lifters too) counts
    const dropped = await db.select().from(emails).where(eq(emails.status, 'dropped'));
    expect(dropped.length).toBeGreaterThanOrEqual(1);
    expect(await remindersDroppedToday(db, after)).toBe(dropped.length);
  });

  it('meet week Monday 9 am, the platform open Friday 6 am, live in an hour Saturday 7 pm (dropped at 8)', async () => {
    await clear();
    const l = await her();
    const at = (iso: string) => queueReminders(db, new Date(iso), ENV);
    await at('2027-02-22T13:59:00Z');
    expect(await mine(l.id, 'meet_week')).toHaveLength(0);
    await at('2027-02-22T14:00:00Z');
    const [mw] = await mine(l.id, 'meet_week');
    expect(mw.subject).toBe('Meet week: choose your openers by Thursday');
    expect(mw.body).toBe('Your meet weekend is Feb 26–27. Choose your openers and pick your flight time: https://fm.test/meet-week.');
    await at('2027-02-26T10:59:00Z');
    expect(await mine(l.id, 'platform_open')).toHaveLength(0);
    await at('2027-02-26T11:00:00Z');
    const [po] = await mine(l.id, 'platform_open');
    expect(po).toMatchObject({ subject: 'The platform is open', body: 'Lift your nine attempts any time until Saturday 6 pm Eastern. Good luck, Dana Ruiz.' });
    await at('2027-02-27T23:59:00Z');
    expect(await mine(l.id, 'live_hour')).toHaveLength(0);
    await at('2027-02-28T00:00:00Z');
    const [lh] = await mine(l.id, 'live_hour');
    expect(lh).toMatchObject({ subject: 'Soo is live in an hour', body: 'Meet night starts at 8 pm Eastern. Every woman who totaled is on her screen: https://fm.test/live.' });
    expect(lh.dropAfter).toEqual(winter.liveAt);
    await at('2027-02-28T00:30:00Z');
    expect(await mine(l.id)).toHaveLength(3);
    // her reminders off: the meet weekend emails still come
    const off = await her({ reminders: false });
    await at('2027-02-26T12:00:00Z');
    await at('2027-02-28T00:31:00Z');
    expect((await mine(off.id)).map(e => e.kind).sort()).toEqual(['live_hour', 'platform_open']);
  });

  it('results when the board is final: her place, division and age group, and her card; a bomb-out gets item 128’s email; once; never a demo', async () => {
    await clear();
    const a = await her({ cardName: 'Ana Top' });
    const b = await her({ cardName: 'Bea Next', ageGroup: '40–49' });
    const c = await her({ cardName: 'Cy Bomb' });
    const nine = async (id: string, w: number) => {
      for (const lift of ['squat', 'bench', 'deadlift'] as const)
        await db.insert(attempts).values({ lifterId: id, meetId: winter.id, lift, number: 1, weight: w, status: 'judged', call: 'white', judgedAt: new Date('2027-02-26T15:00:00Z') } as typeof attempts.$inferInsert);
    };
    await nine(a.id, 200);
    await nine(b.id, 150);
    const d = await her({ cardName: 'Di Demo', isDemo: true });
    for (const id of [c.id, d.id])
      await db.insert(attempts).values({ lifterId: id, meetId: winter.id, lift: 'squat', number: 1, weight: 100, status: 'judged', call: 'red', judgedAt: new Date('2027-02-26T15:00:00Z') } as typeof attempts.$inferInsert);
    expect(await queueResults(db, winter, new Date('2027-02-28T15:00:00Z'), ENV)).toBe(3);
    expect(await queueResults(db, winter, new Date('2027-02-28T15:01:00Z'), ENV)).toBe(0);
    const [ea] = await mine(a.id, 'results');
    const [ana] = await db.select().from(lifters).where(eq(lifters.id, a.id));
    expect(ea).toMatchObject({ subject: 'Your Winter 2027 results', body: `1st in Barbell · Open. Your card: https://fm.test/card/${ana.cardToken}.` });
    expect((await mine(b.id, 'results'))[0].body).toMatch(/^1st in Barbell · 40–49\. Your card: https:\/\/fm\.test\/card\/\S+\.$/);
    // item 128: in results' slot, 5.28's words without the lift she missed, a link to her 5.28 page; a demo gets none
    expect(await mine(c.id, 'results')).toMatchObject([{ subject: 'You finished your first meet',
      body: 'Bombed out happens to champions. There’s no total this time, but every lift still counts in your training log. Your next meet is free. We’ve added it to your account. Your meet: https://fm.test/platform/total.' }]);
    expect(await mine(d.id)).toHaveLength(0);
  });

  it('after the replay’s, in order, and only while 20 of the day’s limit are unused; sign-in links still go', async () => {
    await clear();
    const l = await her();
    const at = new Date('2027-03-02T15:00:00Z');
    const q = (kind: EmailKind) => queueEmail(db, { lifterId: l.id, kind, subject: kind, body: kind, sendAfter: new Date(at.getTime() - 1000) });
    for (const k of ['session_today', 'meet_week', 'platform_open', 'live_hour', 'results', 'replay', 'signin', 'signin'] as const) await q(k);
    const out: string[] = [];
    const send: Sender = async m => { out.push(m.subject); return { ok: true, id: `re_${out.length}` }; };
    const env = { ...ENV, EMAIL_DAY_LIMIT: '25' } as NodeJS.ProcessEnv; // reminders only while fewer than 5 are sent
    const r = await sendDue(db, send, at, env);
    expect(out).toEqual(['signin', 'signin', 'replay', 'results', 'live_hour']);
    expect(r.limited).toBe(false);
    await q('signin');
    await sendDue(db, send, new Date(at.getTime() + 60_000), env);
    expect(out.slice(5)).toEqual(['signin']);
    // more room (a new day, or a higher limit): the rest, in order
    await sendDue(db, send, new Date(at.getTime() + 120_000), ENV);
    expect(out.slice(6)).toEqual(['platform_open', 'meet_week', 'session_today']);
  });

  it('the unsubscribe link: signed, a year, only on the session reminder; turning off changes reminders once', async () => {
    await clear();
    const l = await her();
    const now = Date.parse('2026-12-14T12:00:00Z');
    const link = new URL(unsubscribeLink(l.id, ENV, now)!);
    expect(link.origin + link.pathname).toBe('https://fm.test/api/unsubscribe');
    const [id, t, s] = ['l', 't', 's'].map(k => link.searchParams.get(k));
    expect(unsubscribeLifter(id, t, s, ENV, now + 1000)).toBe(l.id);
    expect(unsubscribeLifter(id, t, s!.replace(/^./, c => (c === 'a' ? 'b' : 'a')), ENV, now)).toBeNull();
    expect(unsubscribeLifter(id, String(Number(t) + 1), s, ENV, now)).toBeNull();
    expect(unsubscribeLifter(id, t, s, ENV, now + 364 * 86_400_000)).toBe(l.id); // a 12-week block and then some
    expect(unsubscribeLifter(id, t, s, ENV, now + 366 * 86_400_000)).toBeNull();
    expect(unsubscribeLifter(id, t, s, { ...ENV, SESSION_SECRET: 'other' } as NodeJS.ProcessEnv, now)).toBeNull();
    expect(unsubscribeHeaders(l.id, ENV, now)).toEqual({ 'List-Unsubscribe': `<${link.href}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });

    // the headers go with the session reminder only
    await queueReminders(db, new Date(now), ENV);
    await queueEmail(db, { lifterId: l.id, kind: 'meet_week', subject: 'mw', body: 'mw', sendAfter: new Date(now - 1000) });
    const got: { subject: string; headers?: Record<string, string> }[] = [];
    await sendDue(db, async m => { got.push(m); return { ok: true, id: 're_x' }; }, new Date(now + 1000), ENV);
    expect(got.find(g => g.subject.startsWith('Session'))!.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(got.find(g => g.subject === 'mw')!.headers).toBeUndefined();

    expect(await turnOffReminders(db, l.id)).toBe(true);
    expect(await turnOffReminders(db, l.id)).toBe(false);
    const [row] = await db.select().from(lifters).where(eq(lifters.id, l.id));
    expect(row.reminders).toBe(false);
    expect(await sessionReminder(db, row, new Date('2026-12-16T12:00:00Z'), ENV)).toBeNull();
  });

  it('"Show each email": all eight of piece 20, sign-in first, in its words (item 128 included)', () => {
    const all = sampleEmails(ENV);
    expect(all.map(e => e.name)).toEqual(['Sign-in', 'Your session is today', 'Meet week', 'Platform open', 'Live in an hour', 'Soo moments', 'Bombed out', 'Results']);
    expect(all.map(e => e.subject)).toEqual([
      'Your First Meet sign-in link', 'Session A today: Squat and Bench press', 'Meet week: choose your openers by Thursday', 'The platform is open',
      'Soo is live in an hour', 'Soo just read your name', 'You finished your first meet', 'Your Winter 2027 results',
    ]);
    expect(all[0].body).toMatch(/^Tap to sign in: https:\/\/fm\.test\/signin\/link\?t=sample\. It works for 15 minutes, once\./);
    expect(all[6].body).toMatch(/^Bombed out happens to champions\. .* Your meet: https:\/\/fm\.test\/platform\/total\.$/);
    expect(all[7].body).toBe('3rd in Barbell · 40–49. Your card: https://fm.test/card/sample.');
  });
});
