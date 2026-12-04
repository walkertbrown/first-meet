// The phone's meet video upload (plan 3.10): the server starts an R2 multipart upload at
// meet/<meet>/<lifter>/<attempt>.<ext>, signs 5 MB part PUTs, lists the parts R2 already has
// (so a reloaded phone resumes), and finishes it. Only the attempt's own lifter can.
import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, lifters, meets, type VoidReason } from '@/db/schema';
import { countDemoRun, demoLimitHit, type LimitHit } from '@/lib/demo';
import { extOf, keys, type R2 } from '@/lib/r2';
import { MAX_CLIP_BYTES, benchByBar, logEvent, markUploaded } from '@/lib/queue';
import { cadenceOf, cleanSaidAt, MAX_SENT_POINTS, type BarCadence } from '@/lib/judge/bar-measure';
import { refusalBody, voidAttempt, windowRefusal } from '@/lib/meet-window';

export type UploadStore = Pick<R2, 'startUpload' | 'signPart' | 'listParts' | 'finishUpload' | 'head' | 'putJson' | 'getJson' | 'signedGet'>;
type Fail = { status: 400 | 404 | 409 | 410 | 413 | 429; error: string; limit?: LimitHit; void_reason?: VoidReason; closes_at?: string | null; clip_deadline_at?: string | null };

const isDemoLifter = async (db: Db, id: string) =>
  !!(await db.select({ d: lifters.isDemo }).from(lifters).where(eq(lifters.id, id)))[0]?.d;
const PART_BYTES = 5 * 1024 * 1024;
const MAX_PARTS = Math.ceil(MAX_CLIP_BYTES / PART_BYTES); // a 90 s Home attempt at 1.5 Mbps is about 17 MB

// An id that isn't an attempt, or isn't hers, is the caller's mistake: 404 with no detail, the same answer
// either way (NerdCider and The Playner, 15 Nov). An id that isn't a uuid never reaches Postgres, which
// would throw on it (a 500).
const noAttempt = () => ({ status: 404, error: 'no such attempt' }) as Fail;
async function own(db: Db, attemptId: string, lifterId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId)) return noAttempt();
  const [a] = await db.select().from(attempts).where(and(eq(attempts.id, attemptId)));
  if (!a || a.lifterId !== lifterId) return noAttempt();
  return a;
}

const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && 'error' in x;

type AttemptRow = typeof attempts.$inferSelect;
const meetOf = async (db: Db, a: AttemptRow) => (await db.select().from(meets).where(eq(meets.id, a.meetId)))[0];

/**
 * The meet window (3.8, item 85): a 410 the phone words as "The platform has closed" or "Your clip
 * arrived too late". An attempt already void says why again, so a retry after the refusal gets the
 * same sheet. `recordedAt`: when this upload says recording started (only the start knows it).
 */
async function windowCheck(db: Db, a: AttemptRow, recordedAt: Date | null, now: Date): Promise<Fail | null> {
  const m = await meetOf(db, a);
  if (!m) return null;
  if (a.status === 'void') return a.voidReason === 'after_close' || a.voidReason === 'upload_late' ? { status: 410, ...refusalBody(m, a.voidReason) } : null;
  if (!['declared', 'recording', 'uploading'].includes(a.status)) return null;
  const why = windowRefusal(m, recordedAt, now);
  if (!why) return null;
  await voidAttempt(db, a.id, why);
  await logEvent(db, 'upload_refused', { why }, a.id);
  return { status: 410, ...refusalBody(m, why) };
}

/**
 * recorded_at is the phone's (3.4): when it started recording. A time it can't have recorded at is
 * held to what it can: no later than now, no earlier than the attempt was declared. None, or not a
 * time: now, as before.
 */
export function phoneRecordedAt(sent: unknown, declaredAt: Date, now = new Date()): Date {
  const t = typeof sent === 'string' || typeof sent === 'number' ? new Date(sent).getTime() : NaN;
  if (!Number.isFinite(t)) return now;
  return new Date(Math.min(now.getTime(), Math.max(declaredAt.getTime(), t)));
}

/** Starts (or, for the same attempt, starts again) the upload. */
export async function startAttemptUpload(db: Db, store: UploadStore, attemptId: string, lifterId: string, type: string, device = 'unknown', recordedAt?: unknown, now = new Date()) {
  const a = await own(db, attemptId, lifterId);
  if (isFail(a)) return a;
  const at = a.recordedAt ?? phoneRecordedAt(recordedAt, a.createdAt, now);
  const refused = await windowCheck(db, a, at, now);
  if (refused) return refused;
  if (!['declared', 'recording', 'uploading'].includes(a.status)) return { status: 409, error: `attempt is ${a.status}` } as Fail;
  const ext = extOf(type);
  if (!ext) return { status: 400, error: 'video/webm or video/mp4 only' } as Fail;
  // every demo attempt is a paid Workflow run (5.36): refused before anything is uploaded
  if (await isDemoLifter(db, lifterId)) {
    const hit = await demoLimitHit(db, lifterId);
    if (hit) return { status: 429, error: 'limit', limit: hit } as Fail;
  }
  const key = keys.meetVideo(a.meetId, a.lifterId, a.id, ext);
  const uploadId = await store.startUpload(key, `video/${ext}`);
  await db.update(attempts).set({ videoKey: key, status: 'uploading', recordedAt: at }).where(eq(attempts.id, a.id));
  // one upload tried, for /ops "failed or refused uploads, by device" (2.4)
  await logEvent(db, 'upload_started', { device }, a.id);
  return { status: 200 as const, key, uploadId };
}

/**
 * The phone gave up on an upload ("Your clip didn't send", 3.11): it tells the server why, for /ops.
 * A refusal the server already logged for this upload isn't counted twice. `before_start`: the phone
 * turned the clip down before any upload began (too big), so it counts as an upload tried too.
 */
export async function uploadFailed(db: Db, attemptId: string, lifterId: string, body: { error?: unknown; before_start?: unknown }, device = 'unknown') {
  const a = await own(db, attemptId, lifterId);
  if (isFail(a)) return a;
  const error = typeof body.error === 'string' ? body.error.replace(/[^\x20-\x7E]/g, '').slice(0, 80) : 'unknown';
  const beforeStart = body.before_start === true;
  const [dup] = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from events r
    where r.attempt_id = ${a.id} and r.kind in ('upload_refused', 'upload_failed')
      and r.at >= coalesce((select max(s.at) from events s where s.attempt_id = ${a.id} and s.kind = 'upload_started'), now() - interval '10 minutes')`);
  if (!beforeStart && Number(dup?.n ?? 0) > 0) return { status: 200 as const, counted: false };
  await logEvent(db, 'upload_failed', { device, error, before_start: beforeStart }, a.id);
  return { status: 200 as const, counted: true };
}

export async function signParts(db: Db, store: UploadStore, attemptId: string, lifterId: string, uploadId: string, parts: number[], now = new Date()) {
  const a = await own(db, attemptId, lifterId);
  if (isFail(a)) return a;
  const refused = await windowCheck(db, a, a.recordedAt, now);
  if (refused) return refused;
  if (!a.videoKey || a.status !== 'uploading') return { status: 409, error: 'no upload started' } as Fail;
  if (!uploadId || !parts.length || parts.some(p => !Number.isInteger(p) || p < 1 || p > MAX_PARTS)) return { status: 400, error: 'bad parts' } as Fail;
  const urls: Record<number, string> = {};
  for (const p of parts.slice(0, MAX_PARTS)) urls[p] = await store.signPart(a.videoKey, uploadId, p);
  return { status: 200 as const, urls };
}

export async function partsDone(db: Db, store: UploadStore, attemptId: string, lifterId: string, uploadId: string, now = new Date()) {
  const a = await own(db, attemptId, lifterId);
  if (isFail(a)) return a;
  const refused = await windowCheck(db, a, a.recordedAt, now);
  if (refused) return refused;
  if (!a.videoKey) return { status: 409, error: 'no upload started' } as Fail;
  if (a.status !== 'uploading') return { status: 200 as const, done: true, parts: [] };
  const parts = await store.listParts(a.videoKey, uploadId);
  if (parts === null) return { status: 404, error: 'upload not found' } as Fail;
  return { status: 200 as const, done: false, parts };
}

/**
 * POST /api/attempts/:id/uploaded (3.9 step 1): finishes the multipart upload if it isn't yet,
 * saves command_times, and queues the attempt. Safe to call again.
 */
export type UploadedBody = {
  upload_id?: string; parts?: { part: number; etag: string }[]; command_times?: Record<string, number>;
  /** Bench (3.4b, item 110): the phone's own path, [t, x, y, score, lost]; checked when the server's track comes in. */
  bar_path?: unknown;
  /** Bench (item 114): "frame" or "refresh"; missing or anything else reads as "refresh". */
  bar_cadence?: unknown;
  /** Bench (item 114): the frame callback's counts, for /ops. */
  bar_frames?: unknown;
};

/** The sent path as saved at `bar/<attempt>.json` until the server's track comes in (takeBar checks it then). */
export type SentBarFile = { sent: unknown; cadence: BarCadence; frames: BarFrames | null };
export type BarFrames = { fell_back: boolean; frames: number; skipped: number };

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(1e7, Math.round(v)) : 0);
function framesOf(v: unknown): BarFrames | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  return { fell_back: o.fell_back === true, frames: count(o.frames), skipped: count(o.skipped) };
}

export async function attemptUploaded(db: Db, store: UploadStore, attemptId: string, lifterId: string,
  body: UploadedBody, now = new Date(), device = 'unknown') {
  const a = await own(db, attemptId, lifterId);
  if (isFail(a)) return a;
  // 3.8: an upload that finishes after the clip deadline is refused, before R2 puts it together
  const refused = await windowCheck(db, a, a.recordedAt, now);
  if (refused) return refused;
  if (a.status === 'uploading' && a.videoKey && !(await store.head(a.videoKey))) {
    if (!body.upload_id || !body.parts?.length) return { status: 400, error: 'upload_id and parts are needed' } as Fail;
    const listed = await store.listParts(a.videoKey, body.upload_id);
    if (listed && listed.reduce((n, x) => n + x.bytes, 0) > MAX_CLIP_BYTES) {
      await db.update(attempts).set({ status: 'declared', videoKey: null, recordedAt: null }).where(eq(attempts.id, a.id));
      await logEvent(db, 'upload_refused', { bytes: listed.reduce((n, x) => n + x.bytes, 0), why: 'too big' }, a.id);
      return { status: 413, error: 'clip too big' } as Fail;
    }
    await store.finishUpload(a.videoKey, body.upload_id, body.parts);
  }
  let ct = body.command_times && typeof body.command_times === 'object' ? body.command_times : null;
  // item 114: said_at is for /ops only; what isn't well formed is dropped, never a close call
  if (ct && 'said_at' in ct) {
    const said = cleanSaidAt(ct);
    const rest: Record<string, unknown> = { ...ct };
    delete rest.said_at;
    ct = (said ? { ...rest, said_at: said } : rest) as Record<string, number>;
  }
  const fresh = ['declared', 'recording', 'uploading'].includes(a.status);
  // 3.4b, item 110: a bench's own path waits in R2 for the server's track, which checks it (takeBar)
  const bench = fresh && benchByBar({ ...a, commandTimes: ct ?? a.commandTimes });
  let sent: SentBarFile | null = null;
  if (bench) {
    const c = cadenceOf(body.bar_cadence);
    const raw = body.bar_path ?? null;
    sent = { sent: Array.isArray(raw) && raw.length > MAX_SENT_POINTS ? 'too_long' : raw, cadence: c.cadence, frames: framesOf(body.bar_frames) };
    await store.putJson(keys.bar(a.id), sent);
    if (c.unknown !== undefined) await logEvent(db, 'bar_cadence_unknown', { value: c.unknown, device }, a.id);
  }
  const r = await markUploaded(db, store, attemptId, ct);
  if (r.status !== 200) return r as Fail;
  if (sent) {
    const f = sent.frames;
    await logEvent(db, 'bar_path_sent', {
      cadence: sent.cadence, device, points: Array.isArray(body.bar_path) ? body.bar_path.length : null,
      frames: f?.frames ?? null, skipped: f?.skipped ?? null, fell_back: f?.fell_back ?? false,
    }, a.id);
  }
  if (sent?.frames?.fell_back) await logEvent(db, 'bar_cadence_fallback', { device }, a.id);
  if (['declared', 'recording', 'uploading'].includes(a.status) && await isDemoLifter(db, lifterId)) await countDemoRun(db, lifterId, a.id, false);
  return { status: 200 as const, attempt: { id: r.attempt.id, status: r.attempt.status } };
}
