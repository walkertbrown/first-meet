// The data (plan 3.2), in Postgres through Drizzle. Migrations are made from this file
// (`npx drizzle-kit generate`) into web/db/migrations/ and run when the web service starts.
// Weights are in her units; times are UTC.
import { sql } from 'drizzle-orm';
import {
  bigserial, boolean, date, index, integer, jsonb, pgTable, primaryKey, real, smallint, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();

export type Lift = 'squat' | 'bench' | 'deadlift';
/** The next block (5.32): her working weights at 90% and her best judged lifts as caps, from the block before.
 *  `since` is when she joined it: sessions and judged sets before it belong to the old block. */
export type Carry = {
  since: string;
  fromMeetId: string;
  lifts: Partial<Record<Lift, { weight: number | null; reps: number; tempo: boolean; dumbbells: boolean }>>;
  caps: Partial<Record<Lift, { cap: number; at: string; weight?: number }>>;
};
export type Division = 'barbell' | 'home';
export type Light = 'white' | 'red';
export type RepLight = { call: 'white' | 'red' | 'close'; reason: string | null; frame_ms?: number };

export const meets = pgTable('meets', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  opensAt: at('opens_at'),
  closesAt: at('closes_at'),
  liveAt: at('live_at'),
  /** `test`: staging only, made by /signin/test's meet-week buttons (plan 3.1, item 82); nothing that looks for a `real` meet picks it. */
  kind: text('kind').$type<'real' | 'demo' | 'sample' | 'test'>().notNull(),
  status: text('status').$type<'upcoming' | 'open' | 'closed' | 'final'>().notNull().default('upcoming'),
  streamVideoId: text('stream_video_id'),
  streamStartedAt: at('stream_started_at'),
  replayVideoId: text('replay_video_id'),
  liveMinutes: integer('live_minutes').notNull().default(60),
  rollcallRows: smallint('rollcall_rows').notNull().default(1),
  /** The Monday (Eastern) its 12-week block starts (plan 3.2, item 76): the closed page, 5.8, 5.32. */
  blockStartsOn: date('block_starts_on', { mode: 'string' }),
  /** When the flight hour is decided (plan 3.2, 5.23): opens_at − 72 h for a real meet; the test meet's is set by /signin/test. */
  flightHourCutoffAt: at('flight_hour_cutoff_at'),
  /** The last moment a meet clip's upload can finish (plan 3.2, 3.8): closes_at + 6 h for a real meet; the test meet's is set by /signin/test. */
  clipDeadlineAt: at('clip_deadline_at'),
});

export type HomeWeight = { weight: number; kind: 'pair' | 'bell' };

export const lifters = pgTable('lifters', {
  id: id(),
  // unique and lower-case; null for a demo lifter
  email: text('email').unique(),
  cardName: text('card_name').notNull(),
  sayIt: text('say_it').notNull().default(''),
  birthYear: smallint('birth_year'),
  ageGroup: text('age_group'),
  hometown: text('hometown').notNull().default(''),
  whyLine: text('why_line').notNull().default(''),
  units: text('units').$type<'lb' | 'kg'>().notNull().default('lb'),
  division: text('division').$type<Division>().notNull().default('barbell'),
  barWeight: real('bar_weight'),
  homeWeights: jsonb('home_weights').$type<HomeWeight[]>().notNull().default([]),
  homeMeetWeights: jsonb('home_meet_weights').$type<Partial<Record<Lift, number>>>(),
  meetId: uuid('meet_id').references(() => meets.id),
  flightId: uuid('flight_id').references(() => flights.id),
  blockStart: date('block_start'),
  /** Her three session days, 0 = Sunday (4.1; changed in Settings, phase 8). Monday first, they are days A, B, C. */
  sessionDays: smallint('session_days').array().notNull().default(sql`'{1,3,5}'::smallint[]`),
  paidMeetIds: uuid('paid_meet_ids').array().notNull().default(sql`'{}'::uuid[]`),
  seasonPassUntil: date('season_pass_until'),
  freeEntryCredit: boolean('free_entry_credit').notNull().default(false),
  carry: jsonb('carry').$type<Carry>(),
  clipVisibility: text('clip_visibility').$type<'judges' | 'flight' | 'link'>().notNull().default('judges'),
  cornerToken: text('corner_token').unique(),
  cardToken: text('card_token').unique(),
  readinessAnswers: jsonb('readiness_answers'),
  readinessOkAt: at('readiness_ok_at'),
  waiverOkAt: at('waiver_ok_at'),
  reminders: boolean('reminders').notNull().default(true),
  motion: text('motion').$type<'system' | 'off' | 'on'>().notNull().default('system'),
  theme: text('theme').$type<'system' | 'day' | 'lights_down'>().notNull().default('system'),
  sound: boolean('sound').notNull().default(true),
  isReferee: boolean('is_referee').notNull().default(false),
  isHost: boolean('is_host').notNull().default(false),
  isDemo: boolean('is_demo').notNull().default(false),
  /** Joining (5.8–5.12): the email and meet she gave, held on the unpaid row. `email` stays null until the
   *  payment activates her, so an unpaid row is never an account (5.13, approved Dec 1). */
  joinEmail: text('join_email'),
  joinMeetId: uuid('join_meet_id').references(() => meets.id),
  /** When her payment (or a free entry) made her an account: the order flights fill in. */
  joinedAt: at('joined_at'),
  createdAt: createdAt(),
  deletedAt: at('deleted_at'),
}, t => [index('lifters_demo_created').on(t.isDemo, t.createdAt)]);

export const flights = pgTable('flights', {
  id: id(),
  meetId: uuid('meet_id').notNull().references(() => meets.id),
  division: text('division').$type<Division>().notNull(),
  blockStart: date('block_start'),
  number: integer('number').notNull(),
  flightHour: at('flight_hour'),
});

export const flightHourVotes = pgTable('flight_hour_votes', {
  flightId: uuid('flight_id').notNull().references(() => flights.id),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  // 0–7, MEET_WEEK_SLOTS in web/lib/meet-week.ts; she may tick every hour that works (5.23)
  slot: smallint('slot').notNull(),
}, t => [primaryKey({ columns: [t.flightId, t.lifterId, t.slot] })]);

export const sessions = pgTable('sessions', {
  id: id(),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  week: smallint('week').notNull(),
  day: text('day').$type<'A' | 'B' | 'C'>().notNull(),
  scheduledFor: date('scheduled_for'),
  startedAt: at('started_at'),
  doneAt: at('done_at'),
  hurt: text('hurt').$type<'none' | 'knee' | 'back' | 'shoulder' | 'hip_or_wrist' | 'other'>(),
  skippedFilm: boolean('skipped_film').notNull().default(false),
}, t => [
  index('sessions_lifter').on(t.lifterId, t.week, t.day),
  // one open session per day: two "Start session" taps at once made two (NerdCider, phase 7, item 3)
  uniqueIndex('sessions_open_once').on(t.lifterId, t.week, t.day).where(sql`done_at is null`),
]);

export const sets = pgTable('sets', {
  id: id(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  movement: text('movement').notNull(),
  setNo: smallint('set_no').notNull(),
  weight: real('weight'),
  repsTarget: smallint('reps_target'),
  repsDone: smallint('reps_done'),
  // "feel" lives here, per movement (3.2 sessions). On a finder set (4.4) it is her answer to
  // "Could you do 3 more?": easy = "Easily", right = "Maybe", hard = "No".
  feel: text('feel').$type<'easy' | 'right' | 'hard'>(),
  /** web/lib/program.ts SetKind: a working set, a week-11 work-up, the Home last set, a finder set, or "Too heavy to start" */
  kind: text('kind').$type<'work' | 'workup' | 'last' | 'finder' | 'too_heavy'>().notNull().default('work'),
}, t => [uniqueIndex('sets_session_movement_no').on(t.sessionId, t.movement, t.setNo)]);

export const judgedSets = pgTable('judged_sets', {
  id: id(),
  sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  movement: text('movement').notNull(),
  weight: real('weight'),
  reps: smallint('reps').notNull(),
  lights: jsonb('lights').$type<RepLight[]>().notNull(),
  allWhite: boolean('all_white').notNull(),
  clipKey: text('clip_key'),
  /** when "Keep this clip" last handed out its upload link; cleared when the clip is kept (item 2's sweep) */
  clipOfferedAt: at('clip_offered_at'),
  createdAt: createdAt(),
}, t => [index('judged_sets_lifter').on(t.lifterId, t.movement)]);

export type AttemptStatus = 'declared' | 'recording' | 'uploading' | 'queued' | 'judging' | 'close_call' | 'judged' | 'void';
/** Why a `void` attempt isn't judged (plan 3.2, 3.8): it's never a red, and it's never lifted again. */
// item 93: a turn or a lost bar never voids the attempt (it stays declared, with a `turned_void` or
// `lost_bar_void` event); only the final cases do (3.8)
export type VoidReason = 'after_close' | 'upload_late';

export const attempts = pgTable('attempts', {
  id: id(),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  meetId: uuid('meet_id').notNull().references(() => meets.id),
  lift: text('lift').$type<Lift>().notNull(),
  number: smallint('number').notNull(),
  weight: real('weight').notNull(),
  repsDeclared: smallint('reps_declared'),
  repLights: jsonb('rep_lights').$type<RepLight[]>(),
  score: real('score'),
  commandTimes: jsonb('command_times').$type<Record<string, number>>(),
  posesKey: text('poses_key'),
  /**
   * Bench (3.4b, item 110): the plate's path, R2 `bar/<attempt>.json`: the phone's own path, sent with the upload, with
   * item 108's guard marked on it (`source: 'phone'`). With no usable phone path, the server's track (`source: 'server'`),
   * used for the frames and never drawn or measured.
   */
  barKey: text('bar_key'),
  /** Bench (item 110): the server's own track from the plate tap, R2 `bar/<attempt>-server.json`; for the frames where the phone's path is lost. */
  barServerKey: text('bar_server_key'),
  /** Bench (3.4b): the bar's own call, like `lights`; never shown to her or a referee. */
  shadowLights: jsonb('shadow_lights').$type<Light[]>(),
  status: text('status').$type<AttemptStatus>().notNull().default('declared'),
  voidReason: text('void_reason').$type<VoidReason>(),
  videoKey: text('video_key'),
  recordedAt: at('recorded_at'),
  uploadedAt: at('uploaded_at'),
  judgedAt: at('judged_at'),
  call: text('call').$type<'white' | 'red' | 'close'>(),
  lights: jsonb('lights').$type<Light[]>(),
  reason: text('reason'),
  measures: jsonb('measures').$type<Record<string, unknown>>(),
  judgedFrameMs: integer('judged_frame_ms'),
  clipKey: text('clip_key'),
  /** `render_clip` (5.30): `queued`, `rendering`, `ready` or `failed`; `clip_key` is the MP4 at `clips/<attempt>.mp4`. */
  clipStatus: text('clip_status').$type<'queued' | 'rendering' | 'ready' | 'failed'>(),
  /** She tapped "Try again" on a clip that couldn't be made (item 102); a failure after that is the last. */
  clipRetried: boolean('clip_retried').notNull().default(false),
  /** When she shared her card clip from 5.30's Clip segment: this clip, and only this clip, is public (5.30, 5.5). */
  clipSharedAt: at('clip_shared_at'),
  /** Item 119: the content hash of the end card the made clip ends on (her Story's CardView). */
  clipCardHash: text('clip_card_hash'),
  /** Item 119: the end card hash of the clip she last tapped Share or Save to my phone on, on 5.30's Clip segment. */
  clipSentHash: text('clip_sent_hash'),
  /** Item 119: making the clip again for a changed end card failed twice; she keeps the old one, and /ops names it. */
  clipRemakeFailed: boolean('clip_remake_failed').notNull().default(false),
  refereeId: uuid('referee_id').references(() => lifters.id),
  spotChecked: boolean('spot_checked').notNull().default(false),
  isSampleClip: boolean('is_sample_clip').notNull().default(false),
  createdAt: createdAt(),
}, t => [
  uniqueIndex('attempts_one_per_number').on(t.lifterId, t.meetId, t.lift, t.number),
  index('attempts_status').on(t.status),
]);

export const reviews = pgTable('reviews', {
  id: id(),
  attemptId: uuid('attempt_id').notNull().references(() => attempts.id, { onDelete: 'cascade' }),
  // null for the demo referee: a demo lifter deciding their own close call (5.36)
  refereeId: uuid('referee_id').references(() => lifters.id),
  lights: jsonb('lights').$type<Light[]>(),
  reason: text('reason'),
  note: text('note'),
  kind: text('kind').$type<'close_call' | 'second_opinion' | 'spot_check'>().notNull(),
  /** The referee bot's reviews (3.4d, item 88): `referee_id` is empty. */
  byBot: boolean('by_bot').notNull().default(false),
  /** The bot's note for each lamp, Left, Head, Right (3.4d step 5). Shown on 5.33 and 5.36, never on her attempt. */
  lampNotes: jsonb('lamp_notes').$type<(string | null)[]>(),
  createdAt: createdAt(),
}, t => [index('reviews_attempt').on(t.attemptId)]);

/**
 * The referee bot's jobs (3.4d). `lamps`: one attempt sent to a referee. `spot_check`: one lifter's nine
 * clips before the board is final (step 8). `waiting_frames` until `referee_frames` POSTs its frames,
 * then `ready`, leased by the web service's worker (`running`), and `done` or `doubt` (three whites).
 */
export const refereeJobs = pgTable('referee_jobs', {
  id: id(),
  kind: text('kind').$type<'lamps' | 'spot_check'>().notNull().default('lamps'),
  attemptId: uuid('attempt_id').references(() => attempts.id, { onDelete: 'cascade' }),
  lifterId: uuid('lifter_id').references(() => lifters.id, { onDelete: 'cascade' }),
  status: text('status').$type<'waiting_frames' | 'ready' | 'running' | 'done' | 'doubt'>().notNull().default('waiting_frames'),
  /** [{ n, t_ms, key, attempt_id?, sha256 }]: the JPEGs at `referee/<attempt>/<n>.jpg` */
  frames: jsonb('frames').$type<RefereeFrame[]>(),
  framesReadyAt: at('frames_ready_at'),
  /** `referee_frames` runs started for this job, and when the last began: a second try after 5 minutes, then `no_frames` */
  framesTries: integer('frames_tries').notNull().default(0),
  framesStartedAt: at('frames_started_at'),
  /** after a try whose calls all errored, not before this (step 7's 30 minutes of errors) */
  nextTryAt: at('next_try_at'),
  workerId: text('worker_id'),
  leaseUntil: at('lease_until'),
  tries: integer('tries').notNull().default(0),
  firstErrorAt: at('first_error_at'),
  lastError: text('last_error'),
  /** `doubt`'s reason: `no_key`, `spend_limit`, `api_failing`, `too_slow`, `no_frames` (step 7) */
  doubtReason: text('doubt_reason'),
  /** Every API call, the warm-up included: tokens, cost, stop reason, model, ms (steps 3 and 10). */
  calls: jsonb('calls').$type<RefereeCall[]>().notNull().default(sql`'[]'::jsonb`),
  /** Each lamp's answer, Left, Head, Right, after step 4's second ask. Spot check: the one answer. */
  answers: jsonb('answers').$type<unknown[]>(),
  costUsd: real('cost_usd').notNull().default(0),
  /** Staging's "Referee bot test answers" (step 7): what this job fakes from Anthropic. Null: real. */
  testAnswers: text('test_answers'),
  decidedAt: at('decided_at'),
  createdAt: createdAt(),
}, t => [
  index('referee_jobs_ready').on(t.status, t.framesReadyAt),
  uniqueIndex('referee_jobs_one_open').on(t.attemptId, t.kind).where(sql`${t.status} in ('waiting_frames', 'ready', 'running')`),
]);

/** A spot check's problem (3.4d step 8, 5.33): an attempt whose weight didn't show, a Home press with bent arms, or not the same lifter. */
export type SpotProblem = { kind: 'weight_not_visible' | 'arms_bent'; attemptId: string } | { kind: 'not_same_lifter' };
/** What a spot check found. `checked`: nothing (a not-sure answer too). `doubt`: the bot couldn't look (counts as checked). */
/** `no_referee`: B (3.4d step 11 item 9), saved as checked when it's made, with nobody looking. */
export type SpotFinding = { outcome: 'checked' | 'problem' | 'doubt' | 'no_referee'; problems: SpotProblem[] };

/**
 * One lifter's spot check (3.4d step 8, 5.33, item 104): made once she's in a top 3 after the clip
 * deadline, and kept if she moves out. `bot` is the referee bot's finding (its job is `job_id`);
 * `person` is a referee's on `/referee/spot`, which stands over the bot's.
 */
export const spotChecks = pgTable('spot_checks', {
  id: id(),
  meetId: uuid('meet_id').notNull().references(() => meets.id, { onDelete: 'cascade' }),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  jobId: uuid('job_id').references(() => refereeJobs.id, { onDelete: 'set null' }),
  bot: jsonb('bot').$type<SpotFinding>(),
  person: jsonb('person').$type<SpotFinding>(),
  refereeId: uuid('referee_id').references(() => lifters.id),
  decidedAt: at('decided_at'),
  createdAt: createdAt(),
}, t => [uniqueIndex('spot_checks_lifter').on(t.lifterId), index('spot_checks_meet').on(t.meetId)]);

/** Small settings an admin sets on /ops: staging's "Referee bot test answers" (3.4d step 7). */
export const opsSettings = pgTable('ops_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

/** `up_close`: "the bar up close" (3.4d step 11.3), one picture for the bot only, never shown to people. */
export type RefereeFrame = { n: number; t_ms: number; key: string; attempt_id?: string; sha256?: string; note?: string; up_close?: true };
export type RefereeCall = {
  lamp: 'warm' | 'left' | 'head' | 'right' | 'spot'; try: number; model: string | null; stop: string | null;
  input: number; cache_write: number; cache_read: number; output: number; cost_usd: number; ms: number; error?: string;
};

export const cheers = pgTable('cheers', {
  id: id(),
  kind: text('kind').$type<'white_lights' | 'strong' | 'got_this' | 'see_you'>().notNull(),
  fromLifterId: uuid('from_lifter_id').references(() => lifters.id, { onDelete: 'cascade' }),
  fromCornerName: text('from_corner_name'),
  toLifterId: uuid('to_lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  attemptId: uuid('attempt_id').references(() => attempts.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  /** when a banner showed it to her (5.24, item 80); empty ones show when she next opens the platform */
  seenAt: at('seen_at'),
}, t => [
  // one cheer per sender per attempt or session
  uniqueIndex('cheers_one_per_sender').on(t.toLifterId, sql`coalesce(${t.fromLifterId}::text, ${t.fromCornerName})`, sql`coalesce(${t.attemptId}, ${t.sessionId})`),
]);

export const readouts = pgTable('readouts', {
  id: id(),
  meetId: uuid('meet_id').notNull().references(() => meets.id),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<'read' | 'rollcall'>().notNull(),
  at: at('at').notNull().defaultNow(),
  streamOffsetS: real('stream_offset_s'),
}, t => [index('readouts_meet_kind').on(t.meetId, t.kind), index('readouts_lifter_at').on(t.lifterId, t.at)]);

export type EmailKind = 'signin' | 'read' | 'rollcall' | 'replay'
  // piece 20's reminders (phase 8), sent after the replay's, only while 20 of the day's limit are unused
  | 'results' | 'live_hour' | 'platform_open' | 'meet_week' | 'session_today'
  // /ops "Send each email to me" (phase 8): sent at once, to the admin
  | 'test';
/**
 * Email waiting to go through Resend (plan 2, 5.29; The Playner, Nov 28): sent in kind order
 * (sign-in links, "Soo just read your name", the roll call's, the replay's) up to the day's limit.
 * A read-out's waits about 50 s, and goes only if her phone never showed it.
 */
export const emails = pgTable('emails', {
  id: id(),
  /** Null only for 5.13's "no account" email, which goes to `to_email`. */
  lifterId: uuid('lifter_id').references(() => lifters.id, { onDelete: 'cascade' }),
  toEmail: text('to_email'),
  kind: text('kind').$type<EmailKind>().notNull(),
  readoutId: uuid('readout_id').references(() => readouts.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  sendAfter: at('send_after').notNull().defaultNow(),
  status: text('status').$type<'waiting' | 'sent' | 'seen' | 'no_key' | 'failed' | 'dropped'>().notNull().default('waiting'),
  sentAt: at('sent_at'),
  providerId: text('provider_id'),
  error: text('error'),
  /** Failed sends so far that are tried again (The Playner, Dec 1): a 429 for going too fast, a 5xx, a network error. */
  tries: integer('tries').notNull().default(0),
  /** While a send waits to be tried again; it keeps its place in the order (`send_after` doesn't move). */
  retryAt: at('retry_at'),
  /** A reminder's one-per key ("session_today:<lifter>:<day>"), so a tick never queues it twice (phase 8). */
  key: text('key'),
  /** Past this, a waiting reminder is dropped, not sent late (session today: the day's end; live in an hour: 8 pm). */
  dropAfter: at('drop_after'),
  createdAt: createdAt(),
}, t => [index('emails_waiting').on(t.status, t.sendAfter), index('emails_sent_at').on(t.sentAt), uniqueIndex('emails_key').on(t.key)]);

export const judgeQueue = pgTable('judge_queue', {
  attemptId: uuid('attempt_id').notNull().references(() => attempts.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<'poses' | 'clip'>().notNull(),
  enqueuedAt: at('enqueued_at').notNull().defaultNow(),
  requeued: boolean('requeued').notNull().default(false),
  nextTryAt: at('next_try_at').notNull().defaultNow(),
  workerId: text('worker_id'),
  leasedUntil: at('leased_until'),
  clipSeconds: real('clip_seconds').notNull().default(30),
  /** Item 119: a clip made again because her end card changed; her old clip stays `ready` meanwhile. */
  remake: boolean('remake').notNull().default(false),
  /** The end card hash this clip run was given (item 119), kept on her attempt when the clip is made. */
  cardHash: text('card_hash'),
  startedAt: at('started_at'),
  lastError: text('last_error'),
}, t => [
  primaryKey({ columns: [t.attemptId, t.kind] }),
  index('judge_queue_waiting').on(t.kind, t.nextTryAt).where(sql`${t.workerId} is null`),
]);

export const judgeWorkers = pgTable('judge_workers', {
  workerId: text('worker_id').primaryKey(),
  runId: text('run_id'),
  startedAt: at('started_at').notNull().defaultNow(),
  lastSeenAt: at('last_seen_at'),
  attemptsDone: integer('attempts_done').notNull().default(0),
  endedAt: at('ended_at'),
  // when it last asked and got nothing (204); "idle" = that was within the last 2 s (3.9)
  idleAt: at('idle_at'),
  commit: text('commit'),
  // when the dispatcher last asked Render about a worker that hasn't shown up
  checkedAt: at('checked_at'),
}, t => [index('judge_workers_alive').on(t.endedAt)]);

export const awards = pgTable('awards', {
  meetId: uuid('meet_id').notNull().references(() => meets.id),
  lifterId: uuid('lifter_id').notNull().references(() => lifters.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
}, t => [primaryKey({ columns: [t.meetId, t.lifterId, t.kind] })]);

/** Each paid Stripe Checkout Session, activated once (piece 15): the webhook and /welcome both land here,
 *  and a replay changes nothing. */
export const checkouts = pgTable('checkouts', {
  sessionId: text('session_id').primaryKey(),
  pendingId: uuid('pending_id').notNull(),
  lifterId: uuid('lifter_id').references(() => lifters.id, { onDelete: 'set null' }),
  plan: text('plan').$type<'block' | 'season'>().notNull(),
  meetId: uuid('meet_id').references(() => meets.id),
  paymentIntent: text('payment_intent'),
  /** She was already in (5.13): this payment is refunded. */
  alreadyIn: boolean('already_in').notNull().default(false),
  refundedAt: at('refunded_at'),
  createdAt: createdAt(),
});

export const emailTokens = pgTable('email_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  email: text('email').notNull(),
  expiresAt: at('expires_at').notNull(),
  usedAt: at('used_at'),
});

export const events = pgTable('events', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  at: at('at').notNull().defaultNow(),
  kind: text('kind').notNull(),
  attemptId: uuid('attempt_id'),
  detail: jsonb('detail').$type<Record<string, unknown>>(),
}, t => [index('events_kind_at').on(t.kind, t.at)]);
