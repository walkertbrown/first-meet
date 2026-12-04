// "How to do it" (plan 5.16) and the warm-up drawings (plan 4.1), drawn to look 7's how-to spec:
// three 120 × 120 frames in a row (start, the hard point, finish), each a third of the column with
// 8 px between, an Eyebrow over each with its step words from content/movements.json, and the
// movement cue on the middle frame only. Warm-ups are one frame, or two for a there-and-back.
// The poses are in lib/howto-poses.ts. Server-safe: no hooks, no client code.
import type { ReactNode } from 'react';
import movements from '../../content/movements.json';
import { FLOOR, type Cue, type Frame, type P, type Weight } from '../lib/howto-poses';
import { FRAMES } from '../lib/howto-poses';
import '../app/howto.css';

type Lift = { name: string; homeName?: string; howto: string[]; frames: number; kind: 'main' | 'swap' | 'accessory' };
type Warmup = { text: string; frames: number; kind: 'warmup' };
export type Movement = Lift | Warmup;
export const MOVEMENTS = movements as Record<string, Movement>;

const line = (a: P, b: P, k: string) => <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;

function weight(w: Weight, k: string): ReactNode {
  const s = w.scale ?? 1;
  const [x, y] = w.at;
  if (w.kind === 'plate') return <circle key={k} className="howto-wt" cx={x} cy={y} r={13 * s} />;
  if (w.kind === 'dumbbell') {
    const [rw, rh] = w.upright ? [10 * s, 16 * s] : [16 * s, 10 * s];
    return <rect key={k} className="howto-wt" x={x - rw / 2} y={y - rh / 2} width={rw} height={rh} />;
  }
  // a kettlebell: the hand holds the top of a square handle over a 20 × 20 bell
  return (
    <g key={k}>
      <path className="howto-fig" d={`M${x - 6} ${y + 7}V${y}H${x + 6}V${y + 7}`} />
      <rect className="howto-wt" x={x - 10} y={y + 7} width={20} height={20} />
    </g>
  );
}

/** The cue's dashed curve and its 6-unit open arrowhead, pointing along the curve's end. */
function cue(c: Cue, k: string): ReactNode {
  const [tx, ty] = c.to;
  const dx = tx - c.via[0], dy = ty - c.via[1];
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const back = 3; // a chevron 6 wide and 3 deep, as in the reference render
  const l: P = [tx - ux * back - uy * back, ty - uy * back + ux * back];
  const r: P = [tx - ux * back + uy * back, ty - uy * back - ux * back];
  const f = (n: number) => Math.round(n * 100) / 100;
  return (
    <g key={k}>
      <path className="howto-cue" d={`M${c.from[0]} ${c.from[1]}Q${c.via[0]} ${c.via[1]} ${tx} ${ty}`} />
      <path className="howto-cue-head" d={`M${f(l[0])} ${f(l[1])}L${tx} ${ty}L${f(r[0])} ${f(r[1])}`} />
    </g>
  );
}

/** One frame on the look's grid. */
export function HowToFrame({ frame }: { frame: Frame }) {
  const back = frame.segs.filter((s) => !s.front);
  const front = frame.segs.filter((s) => s.front);
  return (
    <svg className="howto-svg" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <line className="howto-floor" x1="0" y1={FLOOR} x2="120" y2={FLOOR} />
      {frame.props.length > 0 && <path className="howto-fig" d={frame.props.join('')} />}
      <g className="howto-fig">{back.map((s, i) => line(s.a, s.b, `b${i}`))}</g>
      {frame.weights.map((w, i) => weight(w, `w${i}`))}
      <circle className="howto-fig howto-head" cx={frame.head[0]} cy={frame.head[1]} r={frame.headR} />
      {front.length > 0 && (
        <>
          <g className="howto-halo">{front.map((s, i) => line(s.a, s.b, `h${i}`))}</g>
          <g className="howto-fig">{front.map((s, i) => line(s.a, s.b, `f${i}`))}</g>
        </>
      )}
      {frame.cues.map((c, i) => cue(c, `c${i}`))}
    </svg>
  );
}

/** The three-frame "How to do it" for a lift: each step's words over its drawing, in order. */
export function HowTo({ k }: { k: string }) {
  const m = MOVEMENTS[k];
  const frames = FRAMES[k];
  if (!m || !('howto' in m) || !frames) return null;
  return (
    <ol className="howto">
      {m.howto.map((text, i) => (
        <li key={i} className="howto-step">
          <p className="eyebrow">{text}</p>
          <HowToFrame frame={frames[i]} />
        </li>
      ))}
    </ol>
  );
}

/** A warm-up's drawing: one frame, or two for a there-and-back, under its line. */
export function WarmupDrawing({ k, barbell = false }: { k: string; barbell?: boolean }) {
  const m = MOVEMENTS[k];
  // LookieBot's minor 1: Barbell's light sets are drawn with the bar, not a dumbbell
  const frames = (barbell && FRAMES[`${k}_barbell`]) || FRAMES[k];
  if (!m || !('text' in m) || !frames) return null;
  return (
    <figure className="howto-warmup">
      {/* item 10 (look.md, type: sentences use sentence case; capitals are only for the HUD, eyebrows and lift names) */}
      <figcaption><p className="body-l">{m.text}</p></figcaption>
      <div className="howto">
        {frames.slice(0, m.frames).map((f, i) => <HowToFrame key={i} frame={f} />)}
      </div>
    </figure>
  );
}
