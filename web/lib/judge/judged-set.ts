// The judged set (plan 5.17), judged on the phone. The meet's own commands call it rep by rep (MeetLift), and the
// meet's own judge (judgeAttempt) calls each rep over the same frames, so a white here is the white she'd get on meet
// day. Nothing leaves the phone unless she keeps the clip.
//
// The Barbell bench is the phone's call, not lights (3.4b, look 5.14c): one mark per rep, whether the bar came back up
// after its "Press!". At the meet, the referee bot judges every bench.
//
// A Home set in weeks 8–11 (the last set, 4.3) has no target: the HUD counts reps, and it ends when she taps "Done",
// racks, or stops for 8 s.
import type { Dims, Frame } from './pose';
import type { Spot } from './frame-check';
import { judgeAttempt, type RepLight } from './attempt';
import { MeetLift, type MeetEvent, type MeetLiftName } from './meet-lift';
import type { Gray } from './plate-tracker';
import { RULES, type Rules } from './rules';

/** 5.17: an open set ends when she stops for this long after her last rep. */
export const OPEN_SET_STOP_MS = 8000;
/** 4.3: an open set's most reps (`lastSetMax` in program.json). */
export const OPEN_SET_MAX = 20;

export type SetEvent =
  | { type: 'spot'; t: number; spot: Spot }
  | { type: 'good-spot'; t: number }
  /** "Bar is loaded." / "Weights ready.": the clip's 0 */
  | { type: 'loaded'; t: number }
  | { type: 'tap-ask'; t: number }
  | { type: 'mark'; t: number; x: number; y: number }
  | { type: 'lost'; t: number }
  /** "SQUAT!", "START!", "PRESS!" */
  | { type: 'call'; t: number; word: 'squat' | 'start' | 'press' }
  /** a rep done; `down`: a deadlift's "DOWN!" after it (not the last) */
  | { type: 'rep'; t: number; k: number; down: boolean }
  /** "RACK!" or "DOWN!" at the end; `noRep`: she never lifted */
  | { type: 'end'; t: number; key: 'rack' | 'down'; noRep: boolean; void?: boolean };

/** The set's result: lights per rep, or the bench's marks per rep (true: back up on the call). */
export type SetResult =
  | { kind: 'lights'; lights: RepLight[] }
  | { kind: 'marks'; marks: boolean[] };

export type SetOpts = {
  division: 'barbell' | 'home';
  /** the set's reps; null for an open Home set (weeks 8–11's last set) */
  reps: number | null;
  rules?: Rules;
  skipFrameCheck?: boolean;
};

export class JudgedSetRun {
  readonly lift: MeetLift;
  readonly frames: Frame[] = [];
  /** the clip's command times, in ms from "Bar is loaded." on the frames' clock */
  readonly ct: Record<string, number> = {};
  /** when "Bar is loaded." came, on the frames' clock */
  zero: number | null = null;
  repsSeen = 0;
  ended = false;
  noRep = false;
  voided = false;
  private lastRepAt: number | null = null;
  private calledAt: number | null = null;
  /** the bench: whether each rep came back up after its Press! */
  private backs: boolean[] = [];
  private pressed = false;
  private rules: Rules;

  constructor(private d: Dims, readonly name: MeetLiftName, private opts: SetOpts) {
    this.rules = opts.rules ?? RULES;
    this.lift = new MeetLift(d, name, {
      reps: opts.reps ?? OPEN_SET_MAX, home: opts.division === 'home', rules: this.rules, skipFrameCheck: opts.skipFrameCheck,
    });
  }

  get open() { return this.opts.reps === null; }
  get byBar() { return this.lift.byBar; }
  get wantsBar() { return this.lift.wantsBar; }
  get started() { return this.zero !== null; }

  feed(f: Frame): SetEvent[] {
    if (this.ended) return [];
    if (this.zero !== null && !this.lift.byBar) this.frames.push({ ...f, t: f.t - this.zero });
    return this.take(this.lift.feed(f), f.t);
  }

  feedBar(g: Gray, t: number): SetEvent[] {
    if (this.ended) return [];
    return this.take(this.lift.feedBar(g, t), t);
  }

  idleBar(t: number): SetEvent[] {
    if (this.ended) return [];
    return this.take(this.lift.idleBar(t), t);
  }

  tapBar(g: Gray, x: number, y: number, t = 0) { return this.lift.tapBar(g, x, y, t); }

  /** The time rules with no new frame: an open set ends 8 s after her last rep. */
  tick(t: number): SetEvent[] {
    if (this.ended || !this.open || this.repsSeen === 0 || this.lastRepAt === null) return [];
    if (t - this.lastRepAt < OPEN_SET_STOP_MS) return [];
    return [this.endAt(t)];
  }

  /** "Done": she ends the set herself. */
  done(t: number): SetEvent[] {
    if (this.ended || this.zero === null) return [];
    return [this.endAt(t)];
  }

  private endAt(t: number): SetEvent {
    const key = this.name === 'deadlift' ? 'down' : 'rack';
    this.ended = true;
    this.ct[key] = Math.max(0, Math.round(t - (this.zero ?? t)));
    if (this.repsSeen === 0 && this.calledAt === null) this.noRep = true;
    return { type: 'end', t, key, noRep: this.noRep };
  }

  private take(evs: MeetEvent[], now: number): SetEvent[] {
    const out: SetEvent[] = [];
    for (const e of evs) {
      if (this.ended) break;
      const at = (t: number) => Math.max(0, Math.round(t - (this.zero ?? t)));
      if (e.type === 'loaded') { this.zero = e.t; this.ct.loaded = 0; out.push({ type: 'loaded', t: e.t }); }
      else if (e.type === 'spot' || e.type === 'good-spot' || e.type === 'tap-ask' || e.type === 'mark' || e.type === 'lost') out.push(e);
      else if (e.type === 'call') {
        this.calledAt ??= e.t;
        if (e.word === 'press') this.pressed = true;
        // the clip's keys as the server reads them: the press's first only (the judge reads the window, not each Press!)
        if (!(e.key in this.ct) && !(e.word === 'press' && ('press' in this.ct || 'press_late' in this.ct))) this.ct[e.key] = at(e.t);
        out.push({ type: 'call', t: e.t, word: e.word });
      } else if (e.type === 'rep') {
        this.repsSeen = Math.max(this.repsSeen, e.k || this.repsSeen + 1);
        this.lastRepAt = e.t;
        if (this.lift.byBar) { this.backs.push(this.pressed); this.pressed = false; }
        this.ct[`rep_${this.repsSeen}`] = at(e.t);
        out.push({ type: 'rep', t: e.t, k: this.repsSeen, down: e.down });
      } else if (e.type === 'end') {
        this.ended = true;
        this.ct[e.key] = at(e.t);
        this.noRep = e.noRep; this.voided = !!e.void;
        if (this.lift.byBar && !e.void && !e.noRep) {
          // the last rep: back up on the call when the Rack! came with the bar seen back up after a Press!
          const bar = this.lift.bar?.bar;
          this.backs.push(this.pressed && e.rackWhy === 'up' && !bar?.shortPauseAt);
          this.repsSeen = this.backs.length;
        } else if (this.lift.byBar && e.noRep && this.calledAt !== null && this.pressed) {
          // a rep that never came back up: pressed, then the no-rep rule
          this.backs.push(false);
          this.repsSeen = this.backs.length;
        } else if (!this.lift.byBar && !e.noRep && this.repsSeen === 0 && this.calledAt !== null) {
          // one rep that ended on the command itself (a 1-rep set): counted by the judge below
          this.repsSeen = 1;
        }
        // the set has no result only if she never lifted: a last rep that failed after good ones keeps their calls
        if (this.repsSeen > 0) this.noRep = false;
        out.push({ type: 'end', t: e.t, key: e.key, noRep: this.noRep, ...(e.void ? { void: true } : {}) });
      }
    }
    void now;
    return out;
  }

  /** The set's calls, once it has ended. The bench: its marks. Every other lift: the meet's judge over the frames. */
  result(): SetResult | null {
    if (!this.ended || this.noRep || this.voided) return null;
    if (this.lift.byBar) return this.backs.length ? { kind: 'marks', marks: [...this.backs] } : null;
    const last = this.frames.at(-1);
    const endKey = this.name === 'deadlift' ? 'down' : 'rack';
    const durationMs = Math.max(last?.t ?? 0, this.ct[endKey] ?? 0) + 1;
    const n = Math.max(1, this.repsSeen);
    const v = judgeAttempt(this.frames, { ...this.d, duration: durationMs / 1000 }, this.name, this.ct, this.rules, n);
    const lights: RepLight[] = (v.repLights ?? []).slice(0, n);
    // a rep the phone counted that the judge couldn't see is "too close" (an empty ring), never a white
    while (lights.length < n) lights.push({ call: 'close', reason: 'visibility' });
    return { kind: 'lights', lights };
  }
}

/** The bench's marks as `judged_sets.lights`: back up is white, not back up is red (`not_back_up`). */
export function marksAsLights(marks: boolean[]): RepLight[] {
  return marks.map(b => (b ? { call: 'white', reason: null } : { call: 'red', reason: 'not_back_up' }));
}
