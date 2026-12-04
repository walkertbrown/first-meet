// Staging's test accounts (plan 3.1): /signin/test exists only when STAGING_TEST_SIGNIN is "on"
// AND the service isn't production's (RENDER_SERVICE_NAME). Otherwise a 404, so the setting
// copied to production by mistake still can't open it.
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, flightHourVotes, flights, judgedSets, lifters, meets, opsSettings, reviews, sessions, spotChecks, type Division, type Lift } from '@/db/schema';
import { LIFTS } from '@/lib/meet';
import { DEMO_CAPS, DEMO_HOME_WEIGHTS, demoMeet, demoOpener, newCornerToken } from '@/lib/demo';
import { easternDay } from '@/lib/next-block';
import { etWallToUtc } from '@/lib/meet-week-words';
import { CLIP_GRACE_MS, runClipDeadline } from '@/lib/meet-window';
import { keys } from '@/lib/r2';
import { logEvent } from '@/lib/queue';
import { clipAfterLights, REMAKE_FAULT_KEY } from '@/lib/card/clip-job';

// staging's own rule lives in web/lib/staging.ts, which the mailer reads without this file's imports
export { PRODUCTION_SERVICE, testSigninOn } from '@/lib/staging';

export const TEST_ACCOUNTS = {
  referee: { email: 'test-referee@first-meet.invalid', cardName: 'Test referee', isReferee: true, next: '/referee' },
  admin: { email: 'test-admin@first-meet.invalid', cardName: 'Test admin', isReferee: false, next: '/ops' },
  lifter: { email: 'test-lifter@first-meet.invalid', cardName: 'Test lifter', isReferee: false, next: '/referee' },
} as const;
/** Item 82: the two meet-week lifters, each in her division's flight of the test meet. */
export const MEET_WEEK_ACCOUNTS = {
  meetweek: { email: 'test-meetweek@first-meet.invalid', cardName: 'Test lifter', division: 'barbell' as Division, next: '/meet-week' },
  'meetweek-home': { email: 'test-meetweek-home@first-meet.invalid', cardName: 'Test lifter', division: 'home' as Division, next: '/meet-week' },
} as const;
export type TestWho = keyof typeof TEST_ACCOUNTS;
export type MeetWeekWho = keyof typeof MEET_WEEK_ACCOUNTS;
export const TEST_MEET_SLUG = 'test';
/** Her flightmates, never signed in. Ada and Bea tick Fri 7–8 am, Cleo and Dot Sat 9–10 am: a two-way tie. */
export const TEST_FLIGHTMATES = [
  { name: 'Ada', slot: 0 }, { name: 'Bea', slot: 0 }, { name: 'Cleo', slot: 5 }, { name: 'Dot', slot: 5 },
] as const;

/**
 * The demo host desk's test (5.36): a new demo lifter, her nine lifts already judged good, so she is on
 * /host/sample's Read list at once. Each sign-in makes a new one (the desk reads the newest first).
 */
export async function demoTotaledAccount(db: Db): Promise<{ id: string; next: string }> {
  const meet = await demoMeet(db);
  const [l] = await db.insert(lifters).values({ cardName: 'Test demo total', division: 'barbell', isDemo: true, meetId: meet.id, cornerToken: newCornerToken() }).returning({ id: lifters.id });
  const at = new Date();
  await db.insert(attempts).values(LIFTS.flatMap((lift: Lift) => [1, 2, 3].map(number => {
    const o = demoOpener('barbell', lift);
    return { lifterId: l.id, meetId: meet.id, lift, number, weight: o.weight + (number - 1) * 5, repsDeclared: o.reps, status: 'judged' as const, call: 'white' as const, lights: ['white', 'white', 'white'] as ('white' | 'red')[], judgedAt: at };
  })));
  return { id: l.id, next: '/platform/total' };
}

/** Makes the account if it doesn't exist (keeping its role as the plan has it), and returns its id. */
export async function testAccount(db: Db, who: TestWho): Promise<{ id: string; next: string }> {
  const a = TEST_ACCOUNTS[who];
  const [row] = await db.insert(lifters).values({ email: a.email, cardName: a.cardName, isReferee: a.isReferee })
    .onConflictDoUpdate({ target: lifters.email, set: { isReferee: a.isReferee, deletedAt: null } })
    .returning({ id: lifters.id });
  return { id: row.id, next: a.next };
}


const DAY_MS = 86_400_000;
const addDays = (day: string, n: number) => new Date(new Date(`${day}T12:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

/**
 * The test meet's dates (plan 3.1, item 82): this week is week 12, the window opens the next
 * Friday 6 am Eastern after now, closes that Saturday 6 pm, goes live that Saturday 8 pm, and the
 * flight hour is set an hour from now.
 */
export function testMeetDates(now: Date) {
  const today = easternDay(now);
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  let friday = addDays(today, (5 - weekday(today) + 7) % 7);
  if (etWallToUtc(friday, 6) <= now) friday = addDays(friday, 7);
  const saturday = addDays(friday, 1);
  const closesAt = etWallToUtc(saturday, 18);
  return {
    blockStartsOn: addDays(monday, -77),
    opensAt: etWallToUtc(friday, 6), closesAt, clipDeadlineAt: new Date(closesAt.getTime() + CLIP_GRACE_MS), liveAt: etWallToUtc(saturday, 20),
    flightHourCutoffAt: new Date(now.getTime() + 3_600_000),
  };
}

/** The demo's made-up history (5.36) as her own judged training: the triple at each cap, or 12 reps at each Home weight. */
async function seedHistory(db: Db, lifterId: string, division: Division, now: Date) {
  await db.delete(sessions).where(eq(sessions.lifterId, lifterId));
  await db.delete(judgedSets).where(eq(judgedSets.lifterId, lifterId));
  const at = new Date(now.getTime() - 5 * DAY_MS);
  const [s] = await db.insert(sessions).values({ lifterId, week: 11, day: 'A', startedAt: at, doneAt: at }).returning({ id: sessions.id });
  await db.insert(judgedSets).values(LIFTS.map((lift: Lift) => {
    const reps = division === 'home' ? DEMO_CAPS.home.reps : 3;
    const weight = division === 'home' ? DEMO_CAPS.home.weights[lift] : DEMO_CAPS.barbell[lift];
    return {
      sessionId: s.id, lifterId, movement: lift, weight, reps, allWhite: true, createdAt: at,
      lights: Array.from({ length: reps }, () => ({ call: 'white' as const, reason: null })),
    };
  }));
}

/**
 * Item 82: sets up the test meet afresh, puts her in her division's flight with four made-up
 * flightmates and their two-way tie, and clears her openers, meet weights and votes.
 */
export async function meetWeekAccount(db: Db, who: MeetWeekWho, now = new Date()): Promise<{ id: string; next: string }> {
  const a = MEET_WEEK_ACCOUNTS[who];
  const d = testMeetDates(now);
  const meetValues = { name: 'Test meet', kind: 'test' as const, status: 'upcoming' as const, ...d };
  const [m] = await db.insert(meets).values({ slug: TEST_MEET_SLUG, ...meetValues })
    .onConflictDoUpdate({ target: meets.slug, set: meetValues }).returning({ id: meets.id });
  let [f] = await db.select().from(flights).where(and(eq(flights.meetId, m.id), eq(flights.division, a.division)));
  if (!f) [f] = await db.insert(flights).values({ meetId: m.id, division: a.division, number: 1, blockStart: d.blockStartsOn }).returning();
  await db.update(flights).set({ flightHour: null, blockStart: d.blockStartsOn }).where(eq(flights.id, f.id));

  const her = {
    cardName: a.cardName, division: a.division, units: 'lb' as const, meetId: m.id, flightId: f.id, blockStart: d.blockStartsOn,
    homeWeights: a.division === 'home' ? DEMO_HOME_WEIGHTS : [], homeMeetWeights: null, isReferee: false, isDemo: false, deletedAt: null,
  };
  const [l] = await db.insert(lifters).values({ email: a.email, ...her })
    .onConflictDoUpdate({ target: lifters.email, set: her }).returning({ id: lifters.id });
  await db.delete(attempts).where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, m.id)));
  await seedHistory(db, l.id, a.division, now);

  const mates: string[] = [];
  for (const x of TEST_FLIGHTMATES) {
    const email = `test-flightmate-${x.name.toLowerCase()}${a.division === 'home' ? '-home' : ''}@first-meet.invalid`;
    const mate = { cardName: `${x.name} Test`, division: a.division, meetId: m.id, flightId: f.id, blockStart: d.blockStartsOn, isDemo: false, deletedAt: null };
    const [r] = await db.insert(lifters).values({ email, ...mate }).onConflictDoUpdate({ target: lifters.email, set: mate }).returning({ id: lifters.id });
    mates.push(r.id);
  }
  await db.delete(flightHourVotes).where(eq(flightHourVotes.flightId, f.id));
  await db.insert(flightHourVotes).values(TEST_FLIGHTMATES.map((x, i) => ({ flightId: f.id, lifterId: mates[i], slot: x.slot })));
  return { id: l.id, next: a.next };
}

/** "Set the test meet's flight hour now": the next read decides it, as Tuesday 6 am does for a real meet. */
export async function setTestHourNow(db: Db, now = new Date()) {
  await db.update(meets).set({ flightHourCutoffAt: now }).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
}

const H = 3_600_000;
export type WindowButton = 'open-now' | 'close-now' | 'deadline-now';
export const WINDOW_BUTTONS: Record<WindowButton, string> = {
  'open-now': "Open the test meet’s platform now",
  'close-now': "Close the test meet’s platform now",
  'deadline-now': 'Run the clip deadline now',
};

/**
 * Item 86 (plan 3.1): the test meet's window by hand, so the closed page, the late-clip words and a
 * bomb out can be checked on staging. Open: opens now, closes in 2 h, the clip deadline 6 h after
 * that, live 2 h after the close, the flight hour the hour that holds now and its cutoff now. Close:
 * closes now, the deadline in 6 h, live in 2 h. Deadline: the deadline now, and its job runs at once.
 */
export async function testMeetWindow(db: Db, b: WindowButton, now = new Date()) {
  const [m] = await db.select().from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  if (!m) return false;
  if (b === 'open-now') {
    const closesAt = new Date(now.getTime() + 2 * H);
    await db.update(meets).set({ opensAt: now, closesAt, clipDeadlineAt: new Date(closesAt.getTime() + CLIP_GRACE_MS), liveAt: new Date(closesAt.getTime() + 2 * H), flightHourCutoffAt: now })
      .where(eq(meets.id, m.id));
    await db.update(flights).set({ flightHour: new Date(Math.floor(now.getTime() / H) * H) }).where(eq(flights.meetId, m.id));
  } else if (b === 'close-now') {
    await db.update(meets).set({ closesAt: now, clipDeadlineAt: new Date(now.getTime() + CLIP_GRACE_MS), liveAt: new Date(now.getTime() + 2 * H) })
      .where(eq(meets.id, m.id));
  } else {
    await db.update(meets).set({ clipDeadlineAt: now }).where(eq(meets.id, m.id));
    // "now" has passed by the time the job asks
    await runClipDeadline(db, new Date(now.getTime() + 1), m.id);
  }
  return true;
}

export async function testMeetExists(db: Db) {
  const [m] = await db.select({ id: meets.id }).from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  return !!m;
}

/** Phase 5's spot-check check on staging (item 104): the button's label. */
export const SPOT_SCENE_LABEL = "Give the test meet five Barbell totals past its clip deadline";
/** The scene's totals in kg: hers first, at 580, with squat 1 her only good squat; then Ada, Bea, Cleo, Dot. */
export const SPOT_SCENE_TOTALS = { her: 580, mates: [540, 510, 480, 450] } as const;

/**
 * Sets the test meet past its clip deadline (closed 8 h ago, the deadline a minute ago, not final),
 * clears its spot checks and every attempt in it, and gives the Barbell test lifter and her four
 * flightmates nine judged lifts each, every clip the sample good lift in R2. Her squats 2 and 3 are
 * red, so a spot red on her attempt 1 leaves her with no total and the 4th moves into the top 3.
 * Needs "Sign in as a test lifter in meet week" first.
 */
export async function testSpotScene(db: Db, now = new Date()) {
  // in one transaction under the referee bot's lock: no spot tick sees the meet past its deadline with the
  // old attempts, or half the new ones, and makes a check from them (CI, Dec 4)
  const { BOT_LOCK_KEY } = await import('@/lib/referee/bot');
  return db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(${BOT_LOCK_KEY})`);
    return spotSceneIn(tx as unknown as Db, now);
  });
}

async function spotSceneIn(db: Db, now: Date) {
  const [m] = await db.select().from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  if (!m) return false;
  const emails = [MEET_WEEK_ACCOUNTS.meetweek.email, ...TEST_FLIGHTMATES.map(x => `test-flightmate-${x.name.toLowerCase()}@first-meet.invalid`)];
  const found = await db.select({ id: lifters.id, email: lifters.email }).from(lifters).where(and(inArray(lifters.email, emails), eq(lifters.meetId, m.id)));
  const ids = emails.map(e => found.find(f => f.email === e)?.id);
  if (ids.some(id => !id)) return false;
  await db.update(meets).set({
    status: 'closed', opensAt: new Date(now.getTime() - 10 * H), closesAt: new Date(now.getTime() - 8 * H),
    clipDeadlineAt: new Date(now.getTime() - 60_000), liveAt: new Date(now.getTime() - 6 * H),
  }).where(eq(meets.id, m.id));
  await db.delete(spotChecks).where(eq(spotChecks.meetId, m.id));
  await db.delete(attempts).where(eq(attempts.meetId, m.id));
  await db.update(lifters).set({ units: 'kg', ageGroup: 'Open', division: 'barbell' }).where(inArray(lifters.id, ids as string[]));
  const at = new Date(now.getTime() - 9 * H);
  const rows = (ids as string[]).flatMap((lifterId, i) => LIFTS.flatMap((lift: Lift) => [1, 2, 3].map(number => {
    // hers: squat 200 then two reds at 210, bench 100–110, deadlift 250–270 (580); a mate's: (total / 3 − 30) + 10 a lift
    const base = i === 0 ? { squat: 190, bench: 95, deadlift: 240 }[lift] : SPOT_SCENE_TOTALS.mates[i - 1] / 3 - 30;
    const weight = i === 0 ? (lift === 'squat' ? (number === 1 ? 200 : 210) : base + number * (lift === 'bench' ? 5 : 10)) : base + number * 10;
    const red = i === 0 && lift === 'squat' && number > 1;
    return {
      lifterId, meetId: m.id, lift, number, weight, status: 'judged' as const, call: red ? 'red' as const : 'white' as const,
      lights: (red ? ['red', 'red', 'red'] : ['white', 'white', 'white']) as ('white' | 'red')[], reason: red ? 'depth' : null,
      videoKey: keys.sample('good-lift-wabba.mp4'), judgedFrameMs: 3000, recordedAt: at, judgedAt: at,
      commandTimes: (lift === 'squat' ? { loaded: 200, squat: 1500, rack: 6000 } : { loaded: 200, start: 1000, rack: 5000 }) as Record<string, number>,
    };
  })));
  await db.insert(attempts).values(rows);
  return true;
}

/** Item 119's staging run (behind ITEM_119=on): the button beside the platform's, and its refusal on /ops. */
export const GOOD_PRESSES_LABEL = 'Give the test lifter good bench and deadlift attempts now';
export const GOOD_PRESSES_REFUSED = 'Test bench and deadlift not written: the test lifter has no good squat yet.';
/** Each lift's three attempts, as shares of her heaviest good squat. */
export const GOOD_PRESSES_SHARES = [0.4, 0.45, 0.5] as const;

/**
 * "Give the test lifter good bench and deadlift attempts now" (item 119): the Barbell meet-week test lifter's
 * bench and deadlift, three whites each, at about 40%, 45% and 50% of her heaviest good squat (to the plate:
 * 2.5 kg or 5 lb), so a squat 1 on the stand-in camera gives her a total, and a card, and a clip. Her squats
 * stay as they are. Written only in the shared test meet, so they show only on its board and /ops. Without a
 * good squat it writes nothing and says so on /ops. They're marked as the referee bot's lights, so the test
 * referee can change one, as the staging run does. Returns 'no-meet', 'no-squat' or 'ok'.
 */
export async function testGoodPresses(db: Db, now = new Date()): Promise<'no-meet' | 'no-squat' | 'ok'> {
  const [m] = await db.select().from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  if (!m) return 'no-meet';
  const [l] = await db.select().from(lifters).where(and(eq(lifters.email, MEET_WEEK_ACCOUNTS.meetweek.email), eq(lifters.meetId, m.id)));
  const mine = l ? await db.select().from(attempts).where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, m.id))) : [];
  const squat = mine.filter(a => a.lift === 'squat' && a.status === 'judged' && a.call === 'white' && a.weight)
    .sort((a, b) => Number(b.weight) - Number(a.weight))[0];
  if (!l || !squat) {
    await logEvent(db, 'error', { message: GOOD_PRESSES_REFUSED });
    return 'no-squat';
  }
  const step = l.units === 'lb' ? 5 : 2.5;
  const best = Number(squat.weight);
  const weights = GOOD_PRESSES_SHARES.reduce<number[]>((w, share) => {
    const v = Math.max(step, Math.round((best * share) / step) * step);
    return [...w, w.length && v <= w[w.length - 1] ? w[w.length - 1] + step : v];
  }, []);
  await db.delete(attempts).where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, m.id), inArray(attempts.lift, ['bench', 'deadlift'])));
  const rows = (['bench', 'deadlift'] as const).flatMap(lift => weights.map((weight, i) => ({
    lifterId: l.id, meetId: m.id, lift, number: i + 1, weight, status: 'judged' as const, call: 'white' as const,
    lights: ['white', 'white', 'white'] as ('white' | 'red')[], videoKey: squat.videoKey ?? keys.sample('good-lift-wabba.mp4'),
    judgedFrameMs: 3000, recordedAt: now, judgedAt: now,
    commandTimes: { loaded: 200, start: 1000, rack: 5000 } as Record<string, number>,
    // as the referee bot's lights, so the test referee can turn one red ("change", item 88): the staging run's referee change
    measures: { referee_bot: true } as Record<string, unknown>,
  })));
  const made = await db.insert(attempts).values(rows).returning({ id: attempts.id });
  // the bot's review of each, as a decided lift has: so each is on the referee desk with "Change the lights" (5.33)
  await db.insert(reviews).values(made.map(a => ({ attemptId: a.id, refereeId: null, lights: ['white', 'white', 'white'] as ('white' | 'red')[], kind: 'close_call' as const, byBot: true })));
  // a fresh run: staging's re-make switch is off until it's pressed again
  await db.delete(opsSettings).where(eq(opsSettings.key, REMAKE_FAULT_KEY));
  // her total lands with these: her clip is queued as it is after any lights
  await clipAfterLights(db, made[made.length - 1].id);
  return 'ok';
}

/**
 * Item 119's staging run, without the judge (piece 7's item 119 Done line, The Playner, Dec 1, 5:30 PM): the Barbell
 * meet-week test lifter's squat 1 as one good squat, the bot's three white lights, at her saved squat opener (else
 * 100 kg or 225 lb), its clip the sample good lift. Her other squats are cleared. No button: staging's test route
 * only, `who=good-squat`, so the test of re-makes doesn't hang on one exact call from the judge. The judge's own
 * calls are checked by the demo and spot-check tests. Returns 'no-meet', 'no-lifter' or 'ok'.
 */
export async function testGoodSquat(db: Db, now = new Date()): Promise<'no-meet' | 'no-lifter' | 'ok'> {
  const [m] = await db.select().from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  if (!m) return 'no-meet';
  const [l] = await db.select().from(lifters).where(and(eq(lifters.email, MEET_WEEK_ACCOUNTS.meetweek.email), eq(lifters.meetId, m.id)));
  if (!l) return 'no-lifter';
  const squats = await db.select().from(attempts).where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, m.id), eq(attempts.lift, 'squat')));
  const opener = squats.find(a => a.number === 1 && a.weight)?.weight;
  const weight = opener ? Number(opener) : l.units === 'lb' ? 225 : 100;
  await db.delete(attempts).where(and(eq(attempts.lifterId, l.id), eq(attempts.meetId, m.id), eq(attempts.lift, 'squat')));
  const [a] = await db.insert(attempts).values({
    lifterId: l.id, meetId: m.id, lift: 'squat', number: 1, weight, status: 'judged', call: 'white',
    lights: ['white', 'white', 'white'], videoKey: keys.sample('good-lift-wabba.mp4'), judgedFrameMs: 3000, recordedAt: now, judgedAt: now,
    commandTimes: { loaded: 200, start: 1000, rack: 5000 }, measures: { referee_bot: true },
  }).returning({ id: attempts.id });
  await db.insert(reviews).values({ attemptId: a.id, refereeId: null, lights: ['white', 'white', 'white'], kind: 'close_call', byBot: true });
  return 'ok';
}

/** Item 119's staging run: the switch that fails her next re-make, both its tries, through the real failure path. */
export const REMAKE_FAULT_LABEL = "Make the test lifter’s next clip re-make fail";

/**
 * "Make the test lifter's next clip re-make fail": the Barbell meet-week test lifter's next clip made again (item
 * 119) fails both tries, so she keeps the old clip and /ops shows "Old total on her clip · <name>". Her first
 * clip and any other lifter's are made as usual. Used up when it has failed twice, or by her next good presses.
 */
export async function testRemakeFault(db: Db): Promise<boolean> {
  const [m] = await db.select().from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  if (!m) return false;
  const [l] = await db.select({ id: lifters.id }).from(lifters).where(and(eq(lifters.email, MEET_WEEK_ACCOUNTS.meetweek.email), eq(lifters.meetId, m.id)));
  if (!l) return false;
  await db.insert(opsSettings).values({ key: REMAKE_FAULT_KEY, value: l.id })
    .onConflictDoUpdate({ target: opsSettings.key, set: { value: l.id, updatedAt: new Date() } });
  return true;
}

/** 3.4d step 1's staging check (Dec 2): the over-cap road, through the real worker. Read by `framesJob`. */
export const OVER_CAP_TEST_KEY = 'test_referee_frames_over_cap';
export const OVER_CAP_LABEL = "Make the test lifter’s next referee frames go over the cap";

/**
 * "Make the test lifter's next referee frames go over the cap": the next referee frames job for a meet-week test
 * lifter (Barbell or Home) goes over the cap in the worker, so it lands on ERRORS on /ops and the job is `doubt` at
 * once: three whites. The bot only takes a close call with a test answer set or the bot on. Used up after one go.
 */
export async function testFramesOverCap(db: Db): Promise<boolean> {
  const [m] = await db.select().from(meets).where(and(eq(meets.slug, TEST_MEET_SLUG), eq(meets.kind, 'test')));
  if (!m) return false;
  const ls = await db.select({ id: lifters.id }).from(lifters)
    .where(and(eq(lifters.meetId, m.id), inArray(lifters.email, Object.values(MEET_WEEK_ACCOUNTS).map(a => a.email))));
  if (!ls.length) return false;
  const value = ls.map(l => l.id).join(',');
  await db.insert(opsSettings).values({ key: OVER_CAP_TEST_KEY, value })
    .onConflictDoUpdate({ target: opsSettings.key, set: { value, updatedAt: new Date() } });
  return true;
}
