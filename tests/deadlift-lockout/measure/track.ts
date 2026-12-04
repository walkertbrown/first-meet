// Per-frame hip and knee angles (the product's own measure, near side) for a worker pose file (.json or .json.gz).
// npx tsx tests/deadlift-lockout/measure/track.ts <poses> <out.track.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { measure, nearSide, type Frame } from '../../../web/lib/judge/pose';
const [file, out] = process.argv.slice(2);
const p = JSON.parse((file.endsWith('.gz') ? gunzipSync(readFileSync(file)) : readFileSync(file)).toString('utf8')) as { w: number; h: number; fps: number; frames: Frame[] };
const side = nearSide(p.frames);
const rows = p.frames.map(f => {
  if (!f.p) return { t: f.t, hip: null, knee: null };
  const m = measure(f.p, p, side);
  return { t: f.t, hip: +m.hip_deg.toFixed(1), knee: +m.knee_deg.toFixed(1), hipY: +m.hip.y.toFixed(1), torso: +m.torso.toFixed(1), vis: +m.minVis.toFixed(2) };
});
writeFileSync(out, JSON.stringify({ side, w: p.w, h: p.h, fps: p.fps, rows }));
console.log(file.split('/').pop(), side, p.w, p.h, p.fps, rows.length, rows.filter(r => r.hip !== null).length);
