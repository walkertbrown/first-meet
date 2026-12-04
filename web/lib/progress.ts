// Progress (plan 5.19): the numbers behind the page, from her history alone.
import type { Lift } from '@/db/schema';
import { homeKind, homeLoad, LIFTS } from '@/lib/meet';
import { finderResult, meetPlan, type DoneSession, type JudgedRow, type MeetPlanLift, type Profile } from '@/lib/program';

export type ChartPoint = { week: number; y: number; dot: 'white' | 'hollow' | null };
export type LiftProgress = {
  lift: Lift; plan: MeetPlanLift;
  /** Barbell: working weight by week. Home: the weight by week, to week 7. */
  weights: ChartPoint[];
  /** Home, from week 8: reps at her meet weight. */
  reps: ChartPoint[];
  best: { weight: number; reps: number; at: Date } | null;
};

export function progressOf(p: Profile, history: DoneSession[], judged: JudgedRow[]): { lifts: LiftProgress[]; total: number } {
  const plans = meetPlan(p, history, judged);
  const lifts = LIFTS.map(lift => {
    const plan = plans[lift];
    const weeks = [...new Set(history.map(s => s.week))].sort((a, b) => a - b);
    const weights: ChartPoint[] = [];
    const reps: ChartPoint[] = [];
    for (const w of weeks) {
      const rows = history.filter(s => s.week === w).flatMap(s => s.sets).filter(r => r.movement === lift && r.weight !== null);
      const finder = rows.filter(r => r.kind === 'finder');
      const work = rows.filter(r => r.kind === 'work' || r.kind === 'last');
      const js = judged.filter(j => j.movement === lift && j.week === w);
      const dot = js.length ? (js.some(j => j.allWhite) ? 'white' : 'hollow') : null;
      const y = work.length ? Math.max(...work.map(r => r.weight!)) : finder.length ? finderResult(finder) : null;
      if (y === null) continue;
      if (p.division === 'home' && w >= 8) {
        const at = work.filter(r => r.weight === plan.weight).map(r => r.repsDone ?? 0);
        if (at.length) reps.push({ week: w, y: Math.max(...at), dot });
      } else weights.push({ week: w, y, dot });
    }
    const whites = judged.filter(j => j.movement === lift && j.allWhite);
    const score = (j: JudgedRow) => (p.division === 'home' ? j.weight * j.reps : j.weight);
    const b = whites.reduce<JudgedRow | null>((x, j) => (!x || score(j) >= score(x) ? j : x), null);
    return { lift, plan, weights, reps, best: b && { weight: b.weight, reps: b.reps, at: b.at } };
  });
  const total = p.division === 'barbell'
    ? lifts.reduce((n, l) => n + l.plan.cap, 0)
    : lifts.reduce((n, l) => n + homeLoad(l.lift, l.plan.weight, homeKind(l.lift, l.plan.weight, p.owned)) * l.plan.cap, 0);
  return { lifts, total: Math.round(total * 10) / 10 };
}
