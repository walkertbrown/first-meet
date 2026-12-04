// A lift's line chart (plan 5.19, look's dataviz rule: ink only). Weeks across, the value up;
// a filled dot for a week with an all-white judged set, a hollow one for a judged week without.
import type { ChartPoint } from '@/lib/progress';

export function ProgressChart({ points, label, unit }: { points: ChartPoint[]; label: string; unit: string }) {
  if (!points.length) return null;
  const W = 320, H = 140, L = 36, R = 8, T = 10, B = 24;
  const ys = points.map(p => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi === lo) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const wk = points.map(p => p.week);
  const x0 = Math.min(...wk), x1 = Math.max(x0 + 1, ...wk);
  const x = (w: number) => L + ((w - x0) / (x1 - x0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const fmt = (v: number) => String(Math.round(v * 10) / 10);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.week).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const desc = points.map(p => `week ${p.week}: ${fmt(p.y)} ${unit}${p.dot === 'white' ? ', judged all white' : p.dot ? ', judged' : ''}`).join('; ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}. ${desc}.`}>
      <line className="ax" x1={L} x2={W - R} y1={H - B} y2={H - B} />
      <text x={L - 6} y={y(Math.max(...ys)) + 4} textAnchor="end">{fmt(Math.max(...ys))}</text>
      {Math.min(...ys) !== Math.max(...ys) && <text x={L - 6} y={y(Math.min(...ys)) + 4} textAnchor="end">{fmt(Math.min(...ys))}</text>}
      {points.map(p => <text key={`t${p.week}`} x={x(p.week)} y={H - 6} textAnchor="middle">{p.week}</text>)}
      <path className="ln" d={d} />
      {points.filter(p => p.dot).map(p => <circle key={`c${p.week}`} className={`dt ${p.dot}`} cx={x(p.week)} cy={y(p.y)} r={4.5} />)}
    </svg>
  );
}
