// The frame check on each new clip (3.4d step 11, The Playner, Dec 2, 4:19 AM): every new clip goes through it first,
// and a clip that fails is left out and listed. It runs the phone's own MeetLift on the attempt's stretch twice:
//  - as live, with the frame check on: when the spot is first right for 1 s straight ("Good spot."), and the spot's
//    lines on the way;
//  - with the frame check skipped, as build-set.ts cuts every attempt: the commands the set uses.
// With the eye's times on the entry (pull_s: the pull starts; stood_s: the lockout ends), a clip passes when
//  - live, "Good spot." comes before the pull (the spot was right before she lifted), and
//  - the skipped run's attempt holds the whole lift: "Bar is loaded." no later than the pull, and an end command no
//    earlier than the lockout's end.
// The live run's own commands can differ: a lifter in a clip doesn't wait for "Bar is loaded.", so the live caller
// can start mid set-up. Without eye times, the live run must make the same attempt (each command within 0.5 s).
// build-set.ts leaves out an entry whose `frame_check_fail` gives this check's failure.
//   TSX_TSCONFIG_PATH=web/tsconfig.json npx tsx tests/referee-bot/frame-check.ts --poses <dir> [--only id,id]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeetLift, type MeetLiftName } from '../../web/lib/judge/meet-lift';
import type { Frame } from '../../web/lib/judge/pose';

type Poses = { w: number; h: number; duration: number; frames: Frame[] };
type Entry = { id: string; poses: string; lift: MeetLiftName; reps_declared: number | null; from_s: number; until_s: number; command_times?: unknown; pull_s?: number; stood_s?: number; frame_check_fail?: string };
const SLACK_MS = 500;

function arg(name: string) { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; }

function run(p: Poses, e: Entry, skip: boolean) {
  const ml = new MeetLift({ w: p.w, h: p.h }, e.lift, { reps: e.reps_declared, skipFrameCheck: skip });
  const lines = new Map<string, number>();
  let goodSpot: number | null = null, loaded: number | null = null;
  const cmds: { key: string; t: number }[] = [];
  let end: string | null = null;
  for (const f of p.frames) {
    if (f.t < e.from_s * 1000 || f.t > e.until_s * 1000) continue;
    for (const ev of ml.feed(f)) {
      if (ev.type === 'spot' && ev.spot.line) lines.set(ev.spot.line, (lines.get(ev.spot.line) ?? 0) + 1);
      else if (ev.type === 'good-spot') goodSpot = ev.t;
      else if (ev.type === 'loaded') loaded = ev.t;
      else if (ev.type === 'call' || ev.type === 'rep') cmds.push({ key: ev.key, t: ev.t });
      else if (ev.type === 'end') { cmds.push({ key: ev.key, t: ev.t }); end = ev.noRep ? `${ev.key} (no rep)` : ev.key; }
    }
    if (end) break;
  }
  return { goodSpot, loaded, cmds, end, lines };
}

function main() {
  const posesDir = arg('poses');
  if (!posesDir) throw new Error('--poses is needed');
  const only = arg('only')?.split(',');
  const sd = JSON.parse(readFileSync(join(__dirname, 'data', 'squat-deadlift.json'), 'utf8')) as { attempts: Entry[] };
  for (const e of sd.attempts) {
    if (only && !only.includes(e.id)) continue;
    if (e.command_times) { console.log(`${e.id}: stored command times, not run`); continue; }
    const p = JSON.parse(readFileSync(join(posesDir, `${e.poses}.json`), 'utf8')) as Poses;
    const live = run(p, e, false), cut = run(p, e, true);
    const first = cut.cmds[0]?.t ?? null;
    const before = live.goodSpot !== null && first !== null && live.goodSpot < first;
    const same = live.cmds.length === cut.cmds.length && live.cmds.every((c, i) => c.key === cut.cmds[i].key && Math.abs(c.t - cut.cmds[i].t) <= SLACK_MS) && live.end === cut.end;
    const s = (t: number | null) => (t === null ? 'never' : `${(t / 1000).toFixed(2)} s`);
    const cutEnd = cut.end ? cut.cmds[cut.cmds.length - 1].t : null;
    const pass = e.pull_s !== undefined && e.stood_s !== undefined
      ? live.goodSpot !== null && live.goodSpot < e.pull_s * 1000 && cut.loaded !== null && cut.loaded <= e.pull_s * 1000 && cutEnd !== null && cutEnd >= e.stood_s * 1000
      : before && same;
    const recorded = e.frame_check_fail ? 'FAIL' : 'PASS';
    console.log(`${e.id}: ${pass ? 'PASS' : 'FAIL'}${pass === !e.frame_check_fail ? '' : ` (the data says ${recorded}: fix it)`}`);
    if (e.pull_s !== undefined) console.log(`  eye: pull ${e.pull_s} s, lockout ends ${e.stood_s} s; cut loaded ${s(cut.loaded)}`);
    console.log(`  live: Good spot. ${s(live.goodSpot)}, loaded ${s(live.loaded)}, end ${live.end ?? 'none'}; commands ${live.cmds.map(c => `${c.key}@${s(c.t)}`).join(' ') || 'none'}`);
    console.log(`  cut (skipped): first command ${s(first)}, end ${cut.end ?? 'none'}; commands ${cut.cmds.map(c => `${c.key}@${s(c.t)}`).join(' ') || 'none'}`);
    console.log(`  spot lines (frames): ${[...live.lines].map(([l, n]) => `"${l}" ${n}`).join(', ') || 'none'}`);
  }
}

main();
