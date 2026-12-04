// Piece 17's done lines (plan 4, 5.15–5.19): a scripted 12-week run (all "just right") gives the
// expected weights each week for both divisions, and "Knee" swaps to a box squat next session.
// The expected weights are written out by hand from section 4, not computed by the code under test.
import { describe, expect, it } from 'vitest';
import {
  blockStartFor, blockWeek, dayOn, finderNext, finderResult, meetPlan, nextDay, planSession, runScript, step108,
  trainingAsCapSets, usable, type Day, type DoneSession, type JudgedRow, type Profile, type SessionPlan,
} from '@/lib/program';
import { homeCap, homeKind, homeLoad } from '@/lib/meet';
import { progressOf } from '@/lib/progress';

const at = (week: number, day: Day) => new Date(Date.UTC(2026, 11, 7 + (week - 1) * 7 + { A: 0, B: 2, C: 4 }[day], 23));
const fresh = { history: [] as DoneSession[], judged: [] };

/** "lift@week+day" → the working weight (the last set's), for every planned main lift. */
function weights(plans: SessionPlan[]) {
  const out: Record<string, number | null> = {};
  for (const p of plans) for (const m of p.moves) if (m.lift && !m.finder) out[`${m.lift}@${p.week}${p.day}`] = m.sets[m.sets.length - 1].weight;
  return out;
}
const reps = (plans: SessionPlan[]) => {
  const out: Record<string, (number | null)[]> = {};
  for (const p of plans) for (const m of p.moves) if (m.lift && !m.finder) out[`${m.lift}@${p.week}${p.day}`] = m.sets.map(s => s.reps);
  return out;
};

describe('Barbell, 12 weeks, every answer "Just right"', () => {
  const p: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [] };
  // week 1's finder: "Easily", "Easily", "Maybe": squat 45 → 55 → 65, bench 45 → 50 → 55, deadlift 95 → 105 → 115
  const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 0 }, 1, 12, fresh, at);
  const w = weights(run.plans);

  it('week 1 finds her weights, starting at the bar (the deadlift at 95)', () => {
    const a = run.plans[0];
    expect(a.moves.map(m => [m.movement, m.finder ?? false, m.sets[0].weight])).toEqual([['squat', true, 45], ['bench', true, 45], ['row', false, null]]);
    expect(run.plans[1].moves[0]).toMatchObject({ movement: 'deadlift', finder: true, sets: [{ weight: 95, reps: 8 }] });
    expect(run.history[0].sets.filter(s => s.movement === 'squat').map(s => s.weight)).toEqual([45, 55, 65]);
  });

  it('weeks 1–7: a small step each time (squat +10, bench +5, deadlift +10), 3 × 5 and the deadlift 2 × 5', () => {
    expect([w['bench@1B'], w['squat@1C'], w['bench@1C']]).toEqual([55, 65, 60]);
    const squat = [2, 3, 4, 5, 6, 7].flatMap(k => [w[`squat@${k}A`], w[`squat@${k}C`]]);
    expect(squat).toEqual([75, 85, 95, 105, 115, 125, 135, 145, 155, 165, 175, 185]);
    const bench = [2, 3, 4, 5, 6, 7].flatMap(k => [w[`bench@${k}A`], w[`bench@${k}B`], w[`bench@${k}C`]]);
    expect(bench).toEqual([65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120, 125, 130, 135, 140, 145, 150]);
    expect([2, 3, 4, 5, 6, 7].map(k => w[`deadlift@${k}B`])).toEqual([115, 125, 135, 145, 155, 165]);
    const r = reps(run.plans);
    expect(r['squat@2A']).toEqual([5, 5, 5]);
    expect(r['deadlift@2B']).toEqual([5, 5]);
  });

  it('weeks 8–10 start at 108% of week 7, rounded down to a loadable weight, as triples; then a small step each time', () => {
    // ruled Dec 3 (Q4): down to 5 lb steps, never under week 7 plus a small step.
    // squat 185 × 1.08 = 199.8 → 195; bench 150 × 1.08 = 162 → 160; deadlift 165 × 1.08 = 178.2 → 175
    expect([8, 9, 10].flatMap(k => [w[`squat@${k}A`], w[`squat@${k}C`]])).toEqual([195, 205, 215, 225, 235, 245]);
    expect([8, 9, 10].flatMap(k => [w[`bench@${k}A`], w[`bench@${k}B`], w[`bench@${k}C`]])).toEqual([160, 165, 170, 175, 180, 185, 190, 195, 200]);
    expect([8, 9, 10].map(k => w[`deadlift@${k}B`])).toEqual([175, 185, 195]);
    expect(reps(run.plans)['squat@8A']).toEqual([3, 3, 3]);
    expect(reps(run.plans)['deadlift@8B']).toEqual([3, 3]);
  });

  it('week 11 works up to a heavy triple, then 1 × 3 at it', () => {
    expect([w['squat@11A'], w['squat@11C'], w['bench@11A'], w['bench@11B'], w['bench@11C'], w['deadlift@11B']]).toEqual([255, 265, 205, 210, 215, 205]);
    const a = run.plans.find(x => x.week === 11 && x.day === 'A')!.moves[0];
    // 255 × 80% = 204 → 200; × 90% = 229.5 → 225
    expect(a.sets).toEqual([{ kind: 'workup', reps: 3, weight: 200 }, { kind: 'workup', reps: 3, weight: 225 }, { kind: 'work', reps: 3, weight: 255 }]);
  });

  it('week 12 is Monday only: 2 × 3 at each opener (90% of her cap, rounded down)', () => {
    const wk12 = run.plans.filter(x => x.week === 12);
    expect(wk12.map(x => x.day)).toEqual(['A']);
    // caps: her best logged triples, 265 / 215 / 205 → openers 238.5 → 230, 193.5 → 190, 184.5 → 180
    expect(wk12[0].moves.map(m => [m.movement, m.sets.map(s => `${s.reps}×${s.weight}`)])).toEqual([
      ['squat', ['3×230', '3×230']], ['bench', ['3×190', '3×190']], ['deadlift', ['3×180', '3×180']],
    ]);
  });

  it('108% in kg (Q4): down to 2.5 kg, never under week 7 plus a small step', () => {
    const kg: Profile = { division: 'barbell', units: 'kg', bar: 20, owned: [] };
    expect(step108(kg, 'bench', 60)).toBe(62.5); // 64.8 → 62.5
    expect(step108(kg, 'squat', 60)).toBe(65); // 64.8 → 62.5, but week 7 + 5 is 65
    expect(step108(kg, 'squat', 100)).toBe(107.5); // 108 → 107.5, over week 7 + 5
    expect(step108(kg, 'squat', 200)).toBe(215); // 216 → 215
    expect(step108(p, 'bench', 45)).toBe(50); // 48.6 → 45, but week 7 + 5 is 50
  });

  it('kg: the steps are 5 and 2.5', () => {
    const k = runScript({ division: 'barbell', units: 'kg', bar: 20, owned: [] }, { finder: ['right'], feel: 'right', lastSetReps: 0 }, 1, 3, fresh, at);
    const kw = weights(k.plans);
    expect(k.plans[1].moves[0].sets[0].weight).toBe(40); // the deadlift's start
    expect([kw['squat@2A'], kw['squat@2C'], kw['bench@2A'], kw['bench@2B'], kw['deadlift@2B'], kw['deadlift@3B']]).toEqual([25, 30, 25, 27.5, 40, 45]);
  });
});

describe('Home, 12 weeks, every answer "Just right"', () => {
  const owned = [{ weight: 10, kind: 'pair' as const }, { weight: 15, kind: 'pair' as const }, { weight: 20, kind: 'pair' as const }, { weight: 25, kind: 'bell' as const }, { weight: 35, kind: 'bell' as const }];
  const p: Profile = { division: 'home', units: 'lb', owned };
  // the finder: the lightest she owns, then the next: 10 → 15 → 20 for all three ("Easily", "Easily", "Maybe")
  const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 10 }, 1, 12, fresh, at);
  const w = weights(run.plans);
  const r = reps(run.plans);
  const wr = (k: string) => `${w[k]}×${r[k][0]}`;

  it('weeks 1–7: +1 rep a set up to 12, then the next owned weight at 8', () => {
    // the goblet squat: any weight she owns
    const squat = ['1C', '2A', '2C', '3A', '3C', '4A', '4C', '5A', '5C', '6A', '6C', '7A', '7C'].map(k => wr(`squat@${k}`));
    expect(squat).toEqual(['20×8', '20×9', '20×10', '20×11', '20×12', '25×8', '25×9', '25×10', '25×11', '25×12', '35×8', '35×9', '35×10']);
    expect(r['squat@2A']).toEqual([9, 9, 9]);
    // the deadlift: once a week
    expect([2, 3, 4, 5, 6, 7].map(k => wr(`deadlift@${k}B`))).toEqual(['20×8', '20×9', '20×10', '20×11', '20×12', '25×8']);
  });

  it('with no heavier weight, a rep a set past 12 up to 15, then "Lower for a slow count of 3"', () => {
    // the overhead press: pairs only, and 20s are her heaviest pair
    const press = ['1B', '1C', '2A', '2B', '2C', '3A', '3B', '3C', '4A'].map(k => wr(`bench@${k}`));
    expect(press).toEqual(['20×8', '20×9', '20×10', '20×11', '20×12', '20×13', '20×14', '20×15', '20×15']);
    const tempo = (k: string) => run.plans.find(x => `${x.week}${x.day}` === k)!.moves.find(m => m.lift === 'bench')!.tempo ?? false;
    expect([tempo('3C'), tempo('4A'), tempo('7C')]).toEqual([false, true, true]);
  });

  it('weeks 8–11: 2 × her working reps (at most 8), then a last set of as many as she can', () => {
    for (const k of ['8A', '9C', '11A']) {
      expect(run.plans.find(x => `${x.week}${x.day}` === k)!.moves[0].sets).toEqual([
        { kind: 'work', reps: 8, weight: 35 }, { kind: 'work', reps: 8, weight: 35 }, { kind: 'last', reps: null, weight: 35 },
      ]);
    }
    // ruled Dec 3 (4.3): "Just right" adds a rep up to 8, then the next weight she owns; with none heavier, it stays at 8.
    // Week 7's 25 × 9 comes into week 8 at 8 reps; that 8 felt just right, so week 9 is her 35 bell, and 35 is her heaviest
    expect([8, 9, 10, 11].map(k => wr(`deadlift@${k}B`))).toEqual(['25×8', '35×8', '35×8', '35×8']);
    expect([8, 11].map(k => wr(`bench@${k}A`))).toEqual(['20×8', '20×8']);
    // the accessories stay 2 × 10
    expect(run.plans.find(x => x.week === 9 && x.day === 'A')!.moves[2]).toMatchObject({ movement: 'row', sets: [{ reps: 10 }, { reps: 10 }] });
  });

  it('week 12 is Monday only: 2 × half her cap reps at her meet weight', () => {
    const wk12 = run.plans.filter(x => x.week === 12);
    expect(wk12.map(x => x.day)).toEqual(['A']);
    // goblet squat: 10 at 35 (her last sets) → 2 × 5; press: 15 at 20 → 2 × 7; deadlift: 10 at 35 → 2 × 5
    expect(wk12[0].moves.map(m => m.sets.map(s => `${s.reps}×${s.weight}`))).toEqual([['5×35', '5×35'], ['7×20', '7×20'], ['5×35', '5×35']]);
  });
});

describe('the finder (4.4)', () => {
  const bb: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [] };
  it('"Maybe" keeps that weight; "No" goes back one; at most 5 sets', () => {
    expect(finderResult([{ weight: 45, feel: 'easy' }, { weight: 55, feel: 'right' }])).toBe(55);
    expect(finderResult([{ weight: 45, feel: 'easy' }, { weight: 55, feel: 'hard' }])).toBe(45);
    expect(finderResult([{ weight: 45, feel: 'hard' }])).toBe(45);
    const five = [45, 55, 65, 75, 85].map(weight => ({ weight, feel: 'easy' as const }));
    expect(finderNext(bb, 'squat', five.slice(0, 4))).toBe(85);
    expect(finderNext(bb, 'squat', five)).toBeNull();
    expect(finderNext(bb, 'bench', [{ weight: 45, feel: 'easy' }])).toBe(50);
  });

  it('"Too heavy to start": the deadlift goes to dumbbells, and the bar can be tried again', () => {
    const h: DoneSession[] = [
      { week: 1, day: 'A', doneAt: at(1, 'A'), hurt: 'none', sets: [{ movement: 'bench', setNo: 1, kind: 'finder', weight: 45, repsTarget: 8, repsDone: 8, feel: 'right' }] },
      { week: 1, day: 'B', doneAt: at(1, 'B'), hurt: 'none', sets: [{ movement: 'deadlift', setNo: 1, kind: 'too_heavy', weight: 95, repsTarget: 8, repsDone: 0, feel: 'hard' }] },
    ];
    const next = planSession(bb, h, [], 2, 'B')!;
    expect(next.moves[0]).toMatchObject({ movement: 'db_deadlift', lift: null, barRetry: true, sets: [{ reps: 5, weight: null }, { reps: 5, weight: null }] });
    expect(next.judged).toBe('bench');
  });
});

describe('"Anything hurt?" (4.6)', () => {
  const p: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [{ weight: 25, kind: 'pair' }, { weight: 35, kind: 'pair' }] };
  const base = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 0 }, 1, 3, fresh, at);
  const withHurt = (hurt: DoneSession['hurt']) => {
    const h = base.history.map(s => ({ ...s }));
    h[h.length - 1] = { ...h[h.length - 1], hurt };
    return h;
  };
  const plain = planSession(p, base.history, [], 4, 'A')!;

  it('"Knee" swaps to a box squat next session, at the same weight', () => {
    const next = planSession(p, withHurt('knee'), [], 4, 'A')!;
    expect(plain.moves[0]).toMatchObject({ movement: 'squat', sets: [{ weight: 115 }, { weight: 115 }, { weight: 115 }] });
    expect(next.moves[0]).toMatchObject({ movement: 'box_squat', because: 'knee', sets: [{ weight: 115 }, { weight: 115 }, { weight: 115 }] });
    // and only next session: the one after is a squat again
    const after = runScript(p, { finder: [], feel: 'right', lastSetReps: 0 }, 4, 4, { history: withHurt('knee'), judged: [] }, at);
    expect(after.plans[2].moves[0].movement).toBe('squat');
    // the squat isn't judged on a box: day A judges the bench instead
    expect(next.judged).toBe('bench');
  });

  it('"Lower back": the squat and deadlift drop 20% next session; twice in a row, the deadlift becomes a glute bridge that week', () => {
    const next = planSession(p, withHurt('back'), [], 4, 'A')!;
    expect(next.moves[0]).toMatchObject({ movement: 'squat', because: 'back', sets: [{ weight: 90 }, { weight: 90 }, { weight: 90 }] }); // 115 × 0.8 = 92 → 90
    expect(next.moves[1].sets[0].weight).toBe(plain.moves[1].sets[0].weight);
    const h = withHurt('back');
    h.push({ week: 4, day: 'A', doneAt: at(4, 'A'), hurt: 'back', sets: [] });
    const b = planSession(p, h, [], 4, 'B')!;
    expect(b.moves[0]).toMatchObject({ movement: 'glute_bridge', because: 'back_twice' });
  });

  it('"Shoulder": the press becomes a floor press that week, 20% under her bench split across the pair, and day C judges the squat', () => {
    const h = withHurt('shoulder');
    const a = planSession(p, h, [], 4, 'A')!;
    // her bench is 95: 95 × 0.8 / 2 = 38 a hand → her 35s
    expect(a.moves[1]).toMatchObject({ movement: 'floor_press', lift: null, because: 'shoulder', sets: [{ weight: 35 }, { weight: 35 }, { weight: 35 }] });
    h.push({ week: 4, day: 'A', doneAt: at(4, 'A'), hurt: 'none', sets: [] });
    h.push({ week: 4, day: 'B', doneAt: at(4, 'B'), hurt: 'none', sets: [] });
    const c = planSession(p, h, [], 4, 'C')!;
    expect(c.moves[1].movement).toBe('floor_press');
    expect(c.judged).toBe('squat');
    // no dumbbells: the press is left out that week
    const none = planSession({ ...p, owned: [] }, withHurt('shoulder'), [], 4, 'A')!;
    expect(none.moves.map(m => m.movement)).toEqual(['squat', 'row']);
  });

  // ruled Dec 3, 7:25 PM (4.6): "that week" is her next three sessions, whatever day she answers; another such answer
  // in that time starts three more
  const done = (h: DoneSession[], week: number, day: Day, hurt: DoneSession['hurt'] = 'none') => h.push({ week, day, doneAt: at(week, day), hurt, sets: [] });
  const pressIs = (h: DoneSession[], week: number, day: Day) => planSession(p, h, [], week, day)!.moves.find(m => m.movement === 'floor_press' || m.movement === 'bench')!.movement;

  it('"Shoulder" covers her next three sessions, whatever day she answers it', () => {
    // answered at Wednesday's session (4B): Friday, Monday and Wednesday are floor presses; that Friday is the bench again
    const h = base.history.map(s => ({ ...s }));
    done(h, 4, 'A'); done(h, 4, 'B', 'shoulder');
    expect(pressIs(h, 4, 'C')).toBe('floor_press');
    done(h, 4, 'C');
    expect(pressIs(h, 5, 'A')).toBe('floor_press');
    done(h, 5, 'A');
    expect(pressIs(h, 5, 'B')).toBe('floor_press');
    done(h, 5, 'B');
    expect(pressIs(h, 5, 'C')).toBe('bench');
    // planned ahead from the answer, the same three: 4C, 5A, 5B
    const h2 = base.history.map(s => ({ ...s }));
    done(h2, 4, 'A'); done(h2, 4, 'B', 'shoulder');
    expect((['4C', '5A', '5B', '5C'] as const).map(k => pressIs(h2, Number(k[0]), k[1] as Day))).toEqual(['floor_press', 'floor_press', 'floor_press', 'bench']);
  });

  it('another "Shoulder" inside the three starts three more', () => {
    const h = base.history.map(s => ({ ...s }));
    done(h, 4, 'A', 'shoulder'); done(h, 4, 'B'); done(h, 4, 'C', 'shoulder');
    expect((['5A', '5B', '5C', '6A'] as const).map(k => pressIs(h, Number(k[0]), k[1] as Day))).toEqual(['floor_press', 'floor_press', 'floor_press', 'bench']);
  });

  it('"Lower back" twice: the deadlift is a glute bridge for her next three sessions, and a third starts three more', () => {
    // twice in a row at 3C and 4A; 4B is the week's deadlift day, inside the three (4B, 4C, 5A); 5B is past them
    const h = withHurt('back');
    done(h, 4, 'A', 'back');
    const dl = (hh: DoneSession[], week: number) => planSession(p, hh, [], week, 'B')!.moves[0];
    expect(dl(h, 4)).toMatchObject({ movement: 'glute_bridge', because: 'back_twice' });
    const h2 = h.map(s => ({ ...s }));
    done(h2, 4, 'B'); done(h2, 4, 'C'); done(h2, 5, 'A');
    expect(dl(h2, 5).movement).toBe('deadlift');
    // a third "Lower back" at 4C, inside the three: 5A, 5B and 5C, so 5B's deadlift is a glute bridge too
    const h3 = h.map(s => ({ ...s }));
    done(h3, 4, 'B'); done(h3, 4, 'C', 'back'); done(h3, 5, 'A');
    expect(dl(h3, 5)).toMatchObject({ movement: 'glute_bridge', because: 'back_twice' });
  });

  it('"Hip or wrist" and "Something else": the main lifts drop 10%', () => {
    for (const hurt of ['hip_or_wrist', 'other'] as const) {
      const next = planSession(p, withHurt(hurt), [], 4, 'A')!;
      expect(next.moves.slice(0, 2).map(m => m.sets[0].weight)).toEqual([100, 85]); // 115 → 103.5 → 100; 95 → 85.5 → 85
    }
  });

  it('missed reps twice in a row: down 10%', () => {
    const h = base.history.map(s => ({ ...s, sets: s.sets.map(r => ({ ...r })) }));
    for (const s of h.slice(-2)) for (const r of s.sets) if (r.movement === 'bench') r.repsDone = 3;
    // 3A at 80 "just right" → 85; 3B and 3C both missed at 85: 85 × 0.9 = 76.5 → 75
    const next = planSession(p, h, [], 4, 'A')!;
    expect(next.moves[1].sets[0].weight).toBe(75);
  });
});

describe('the calendar', () => {
  it('her week from the block Monday; the session days Mon/Wed/Fri as A, B, C', () => {
    expect(blockWeek('2026-12-07', '2026-12-06')).toBe(0);
    expect(blockWeek('2026-12-07', '2026-12-07')).toBe(1);
    expect(blockWeek('2026-12-07', '2026-12-13')).toBe(1);
    expect(blockWeek('2026-12-07', '2026-12-14')).toBe(2);
    expect(blockWeek('2026-12-07', '2027-02-27')).toBe(12);
    expect(blockWeek('2026-12-07', '2027-03-01')).toBe(13);
    expect([1, 2, 3, 4, 5, 6, 0].map(d => dayOn(d))).toEqual(['A', null, 'B', null, 'C', null, null]);
    expect(dayOn(2, [2, 4, 6])).toBe('A');
    expect(dayOn(0, [0, 2, 4])).toBe('C');
    expect(blockStartFor(1, '2026-12-03')).toBe('2026-11-30');
    expect(blockStartFor(3, '2026-12-03')).toBe('2026-11-16');
  });
  it('the next session is the first of the week not done; week 12 has Monday only', () => {
    expect(nextDay(2, [])).toBe('A');
    expect(nextDay(2, [{ week: 2, day: 'A', doneAt: at(2, 'A'), hurt: 'none', sets: [] }])).toBe('B');
    expect(nextDay(12, [{ week: 12, day: 'A', doneAt: at(12, 'A'), hurt: 'none', sets: [] }])).toBeNull();
  });
  it('the openers come from an all-white judged triple when there is one', () => {
    const p: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [] };
    const run = runScript(p, { finder: ['right'], feel: 'right', lastSetReps: 0, judge: true }, 1, 11, fresh, at);
    const mp = meetPlan(p, run.history, run.judged);
    expect(mp.squat.capJudged).toBe(true);
    expect(mp.squat.opener).toBe(Math.floor((0.9 * mp.squat.cap) / 10) * 10);
  });
});

// ruled Dec 3 (5.36, gap 8): the training demo's made-up history grows so week 12 lands on the demo meet's caps
// and openers, so the two demos never disagree. Written out from 5.36: Barbell caps 115, 75, 135 lb, openers 100,
// 65, 120; Home 12 reps at the 25 lb bell, the pair of 15s and the pair of 20s, openers 10.
describe("the demo history lands on 5.36's caps", () => {
  it('Barbell', () => {
    const p: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [] };
    const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 10, judge: true, capAt: { squat: 115, bench: 75, deadlift: 135 } }, 1, 11, fresh, at);
    const plan = meetPlan(p, run.history, run.judged);
    expect([plan.squat.cap, plan.bench.cap, plan.deadlift.cap]).toEqual([115, 75, 135]);
    expect([plan.squat.opener, plan.bench.opener, plan.deadlift.opener]).toEqual([100, 65, 120]);
    expect([plan.squat.capJudged, plan.bench.capJudged, plan.deadlift.capJudged]).toEqual([true, true, true]);
    // week 12's Monday: two sets at each opener
    expect(planSession(p, run.history, run.judged, 12, 'A')!.moves.map(m => m.sets[0].weight)).toEqual([100, 65, 120]);
  });

  it("Progress's best judged set is the one the opener line cites: same weight, same date, at or under the caps", () => {
    const p: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [] };
    const capAt = { squat: 115, bench: 75, deadlift: 135 };
    const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 10, judge: true, capAt }, 1, 11, fresh, at);
    const prog = progressOf(p, run.history, run.judged);
    for (const l of prog.lifts) {
      expect(l.best).not.toBeNull();
      expect(l.best!.weight).toBe(l.plan.cap);
      expect(l.best!.at.getTime()).toBe(l.plan.capAt!.getTime());
      expect(l.best!.weight).toBeLessThanOrEqual(capAt[l.lift]);
    }
    // the squat held at 115 for weeks: the best is the first all-white 115, the date the cap comes from
    const first115 = run.judged.filter(j => j.movement === 'squat' && j.weight === 115 && j.allWhite).sort((a, b) => a.at.getTime() - b.at.getTime())[0];
    expect(prog.lifts[0].best!.at.getTime()).toBe(first115.at.getTime());
    // and week 12, run, doesn't move it: its sets are at the openers
    const wk12 = runScript(p, { finder: [], feel: 'right', lastSetReps: 10, judge: true, capAt }, 12, 12, run, at);
    expect(progressOf(p, wk12.history, wk12.judged).lifts[0].best!.at.getTime()).toBe(first115.at.getTime());
  });

  it('Home: the best judged set is her cap at her meet weight, on its date', () => {
    const owned = [{ weight: 25, kind: 'bell' as const }, { weight: 15, kind: 'pair' as const }, { weight: 20, kind: 'pair' as const }];
    const p: Profile = { division: 'home', units: 'lb', owned };
    const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 12, judge: true, capAt: { squat: 25, bench: 15, deadlift: 20 } }, 1, 11, fresh, at);
    const prog = progressOf(p, run.history, run.judged);
    expect(prog.lifts.map(l => [l.best!.weight, l.best!.reps, l.best!.at.getTime()])).toEqual(prog.lifts.map(l => [l.plan.weight, l.plan.cap, l.plan.capAt!.getTime()]));
  });

  it('Home', () => {
    const owned = [{ weight: 25, kind: 'bell' as const }, { weight: 15, kind: 'pair' as const }, { weight: 20, kind: 'pair' as const }];
    const p: Profile = { division: 'home', units: 'lb', owned };
    const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 12, judge: true, capAt: { squat: 25, bench: 15, deadlift: 20 } }, 1, 11, fresh, at);
    const plan = meetPlan(p, run.history, run.judged);
    expect([plan.squat.weight, plan.bench.weight, plan.deadlift.weight]).toEqual([25, 15, 20]);
    expect([plan.squat.cap, plan.bench.cap, plan.deadlift.cap]).toEqual([12, 12, 12]);
    expect([plan.squat.opener, plan.bench.opener, plan.deadlift.opener]).toEqual([10, 10, 10]);
  });
});

// NerdCider's phase 7 probe (df4db00), Q1–Q5 and items 11–12, as The Playner ruled them (Dec 3, 11:20 PM)
describe('phase 7 rulings', () => {
  const bb: Profile = { division: 'barbell', units: 'lb', bar: 45, owned: [{ weight: 25, kind: 'pair' }, { weight: 35, kind: 'pair' }] };
  const base = runScript(bb, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 0 }, 1, 3, fresh, at);
  const copy = (h: DoneSession[]) => h.map(s => ({ ...s }));
  const done = (h: DoneSession[], week: number, day: Day, hurt: DoneSession['hurt'] = 'none') => h.push({ week, day, doneAt: at(week, day), hurt, sets: [] });
  const pressIs = (h: DoneSession[], week: number, day: Day) => planSession(bb, h, [], week, day)!.moves.find(m => m.movement === 'floor_press' || m.movement === 'bench')!.movement;

  it('Q1: with one bell and no pair, the overhead press is the bell in both hands, counted as that one weight', () => {
    const p: Profile = { division: 'home', units: 'lb', owned: [{ weight: 25, kind: 'bell' }, { weight: 35, kind: 'bell' }] };
    expect(usable('bench', p.owned)).toEqual([25, 35]);
    const a = planSession(p, [], [], 1, 'A')!;
    expect(a.moves[1]).toMatchObject({ movement: 'bench', finder: true, sets: [{ weight: 25 }] });
    const run = runScript(p, { finder: ['easy', 'right'], feel: 'right', lastSetReps: 10 }, 1, 2, fresh, at);
    expect(run.plans.find(x => x.week === 2 && x.day === 'A')!.moves[1]).toMatchObject({ movement: 'bench', sets: [{ weight: 35 }, { weight: 35 }, { weight: 35 }] });
    expect(homeKind('bench', 35, p.owned)).toBe('bell');
    expect(homeLoad('bench', 35, 'bell')).toBe(35);
    // with a pair, the press stays on pairs, counted as both
    const mixed = [{ weight: 25, kind: 'bell' as const }, { weight: 15, kind: 'pair' as const }];
    expect(usable('bench', mixed)).toEqual([15]);
    expect(homeKind('bench', 15, mixed)).toBe('pair');
    expect(homeLoad('bench', 15, 'pair')).toBe(30);
    // a bell-only lifter's shoulder week: no pair for the floor press, so it's left out
    const h = run.history.map(s => ({ ...s }));
    h[h.length - 1] = { ...h[h.length - 1], hurt: 'shoulder' };
    expect(planSession(p, h, [], 3, 'A')!.moves.map(m => m.movement)).toEqual(['squat', 'row']);
  });

  describe('Q2: a lift not found yet, in a session a hurt answer lightens', () => {
    // week 1 A done (squat and bench found), answered at A; B has the deadlift's first time
    const wk1a = () => copy(base.history.filter(s => s.week === 1 && s.day === 'A'));
    const withHurtAt1A = (hurt: DoneSession['hurt']) => { const h = wk1a(); h[0] = { ...h[0], hurt }; return h; };

    it('Lower back: the deadlift\'s place goes to the glute bridge; its finder runs at its next session that isn\'t lightened', () => {
      const b = planSession(bb, withHurtAt1A('back'), [], 1, 'B')!;
      expect(b.moves[0]).toMatchObject({ movement: 'glute_bridge', because: 'back' });
      expect(b.moves.some(m => m.finder)).toBe(false);
      // B done with the glute bridge; the deadlift's next session (2B) runs the finder at 95
      const run = runScript(bb, { finder: ['easy', 'right'], feel: 'right', lastSetReps: 0 }, 1, 2, { history: withHurtAt1A('back'), judged: [] }, at);
      expect(run.plans.find(x => x.week === 2 && x.day === 'B')!.moves[0]).toMatchObject({ movement: 'deadlift', finder: true, sets: [{ weight: 95, reps: 8 }] });
    });

    it('Lower back: the squat\'s one set is at the bar, with no question, and nothing is set', () => {
      // squat not found yet: 1A had only the bench; 1B answered "Lower back"
      const h: DoneSession[] = [
        { week: 1, day: 'A', doneAt: at(1, 'A'), hurt: 'none', sets: [{ movement: 'bench', setNo: 1, kind: 'finder', weight: 45, repsTarget: 8, repsDone: 8, feel: 'right' }] },
        { week: 1, day: 'B', doneAt: at(1, 'B'), hurt: 'back', sets: [] },
      ];
      const c = planSession(bb, h, [], 1, 'C')!;
      expect(c.moves[0]).toMatchObject({ movement: 'squat', lift: 'squat', unfound: true, because: 'back', sets: [{ kind: 'work', reps: 8, weight: 45 }] });
      expect(c.moves[0].finder).toBeUndefined();
      // she does it; the squat's finder runs at its next session, from the bar
      const run = runScript(bb, { finder: ['easy', 'right'], feel: 'easy', lastSetReps: 0 }, 1, 2, { history: h, judged: [] }, at);
      const logged = run.history.find(s => s.week === 1 && s.day === 'C')!.sets.find(r => r.movement === 'squat')!;
      expect(logged).toMatchObject({ kind: 'work', weight: 45, repsDone: 8, feel: null });
      expect(run.plans.find(x => x.week === 2 && x.day === 'A')!.moves[0]).toMatchObject({ movement: 'squat', finder: true, sets: [{ weight: 45 }] });
    });

    it('Knee: the set is to the box', () => {
      const h: DoneSession[] = [{ week: 1, day: 'A', doneAt: at(1, 'A'), hurt: 'knee', sets: [] }];
      const c = planSession(bb, h, [], 1, 'C')!;
      expect(c.moves[0]).toMatchObject({ movement: 'box_squat', lift: null, unfound: true, because: 'knee', sets: [{ reps: 8, weight: 45 }] });
      // the bench isn't lightened by a knee: its finder runs
      expect(c.moves[1]).toMatchObject({ movement: 'bench', finder: true });
    });

    it('Shoulder: the floor press at her lightest pair, or left out', () => {
      const h: DoneSession[] = [{ week: 1, day: 'A', doneAt: at(1, 'A'), hurt: 'shoulder', sets: [] }];
      expect(planSession(bb, h, [], 1, 'B')!.moves[1]).toMatchObject({ movement: 'floor_press', lift: null, unfound: true, because: 'shoulder', sets: [{ reps: 8, weight: 25 }] });
      expect(planSession({ ...bb, owned: [] }, h, [], 1, 'B')!.moves.map(m => m.movement)).toEqual(['deadlift', 'split_squat']);
    });

    it('Hip, wrist or something else: one set at the finder\'s start; never judged', () => {
      const h: DoneSession[] = [{ week: 1, day: 'A', doneAt: at(1, 'A'), hurt: 'other', sets: [] }];
      const b = planSession(bb, h, [], 1, 'B')!;
      expect(b.moves[0]).toMatchObject({ movement: 'deadlift', unfound: true, because: 'other', sets: [{ reps: 8, weight: 95 }] });
      // a week-2 session with only unfound lifts judges nothing
      const h2: DoneSession[] = [{ week: 2, day: 'A', doneAt: at(2, 'A'), hurt: 'other', sets: [] }];
      expect(planSession(bb, h2, [], 2, 'B')!.judged).toBeNull();
    });
  });

  it('Q3: any hurt answer inside a window starts three more for every open window', () => {
    // "Knee" at 4C inside the shoulder window from 4B: the floor press stays for 5A, 5B and 5C; 6A is the bench
    const h = copy(base.history);
    done(h, 4, 'A'); done(h, 4, 'B', 'shoulder'); done(h, 4, 'C', 'knee');
    expect((['5A', '5B', '5C', '6A'] as const).map(k => pressIs(h, Number(k[0]), k[1] as Day))).toEqual(['floor_press', 'floor_press', 'floor_press', 'bench']);
    // the knee still swaps the next squat to the box
    expect(planSession(bb, h, [], 5, 'A')!.moves[0].movement).toBe('box_squat');
    // "Something else" inside the "lower back twice" window keeps the glute bridge three more
    const b = copy(base.history);
    b[b.length - 1] = { ...b[b.length - 1], hurt: 'back' };
    done(b, 4, 'A', 'back'); done(b, 4, 'B'); done(b, 4, 'C', 'other'); done(b, 5, 'A');
    expect(planSession(bb, b, [], 5, 'B')!.moves[0]).toMatchObject({ movement: 'glute_bridge', because: 'back_twice' });
    // "No, all good" doesn't
    const n = copy(base.history);
    done(n, 4, 'A'); done(n, 4, 'B', 'shoulder'); done(n, 4, 'C', 'none');
    expect((['5A', '5B', '5C'] as const).map(k => pressIs(n, Number(k[0]), k[1] as Day))).toEqual(['floor_press', 'floor_press', 'bench']);
  });

  it('Q5: a Home cap is the most counted reps in any judged last set at that weight, not the week\'s latest', () => {
    const owned = [{ weight: 25, kind: 'bell' as const }, { weight: 20, kind: 'pair' as const }];
    const whites = (n: number, redAt?: number) => Array.from({ length: n }, (_, k) => (k === redAt ? { call: 'red' as const, reason: 'depth' } : { call: 'white' as const, reason: null }));
    const sess = (day: Day, reps: number): DoneSession => ({ week: 9, day, doneAt: at(9, day), hurt: 'none', sets: [
      { movement: 'squat', setNo: 1, kind: 'work', weight: 25, repsTarget: 8, repsDone: 8, feel: 'right' },
      { movement: 'squat', setNo: 2, kind: 'work', weight: 25, repsTarget: 8, repsDone: 8, feel: 'right' },
      { movement: 'squat', setNo: 3, kind: 'last', weight: 25, repsTarget: null, repsDone: reps, feel: 'right' },
    ] });
    // A's last set: 14 reps, a red 14th → 13 counted. C's last set later that week: 10, all white
    const history = [sess('A', 14), sess('C', 10)];
    const judged: JudgedRow[] = [
      { movement: 'squat', weight: 25, reps: 14, allWhite: false, lights: whites(14, 13), week: 9, at: at(9, 'A') },
      { movement: 'squat', weight: 25, reps: 10, allWhite: true, lights: whites(10), week: 9, at: at(9, 'C') },
    ];
    const { judged: js, logged } = trainingAsCapSets(history, judged);
    expect(homeCap('squat', 25, js, logged).reps).toBe(13);
    expect(meetPlan({ division: 'home', units: 'lb', owned }, history, judged).squat.cap).toBe(13);
  });

  it('item 11: week 12 keeps 4.6\'s swaps and cuts; the openers are unchanged', () => {
    const p: Profile = { ...bb };
    const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 0, judge: true, capAt: { squat: 115, bench: 75, deadlift: 135 } }, 1, 11, fresh, at);
    const plain = planSession(p, run.history, run.judged, 12, 'A')!;
    expect(plain.moves.map(m => [m.movement, m.sets[0].weight])).toEqual([['squat', 100], ['bench', 65], ['deadlift', 120]]);
    const last = (hurt: DoneSession['hurt']) => { const h = copy(run.history); h[h.length - 1] = { ...h[h.length - 1], hurt }; return h; };
    // Lower back at 11C: squat and deadlift −20% (100 → 80; 120 → 96 → 95)
    expect(planSession(p, last('back'), run.judged, 12, 'A')!.moves.map(m => [m.movement, m.sets[0].weight, m.because ?? null])).toEqual([['squat', 80, 'back'], ['bench', 65, null], ['deadlift', 95, 'back']]);
    // Knee: the box, same weight
    expect(planSession(p, last('knee'), run.judged, 12, 'A')!.moves[0]).toMatchObject({ movement: 'box_squat', because: 'knee', sets: [{ reps: 3, weight: 100 }, { reps: 3, weight: 100 }] });
    // Shoulder: the floor press, 65 × 0.8 / 2 = 26 → her 25s
    expect(planSession(p, last('shoulder'), run.judged, 12, 'A')!.moves[1]).toMatchObject({ movement: 'floor_press', lift: null, sets: [{ reps: 3, weight: 25 }, { reps: 3, weight: 25 }] });
    // Hip or wrist: −10% (90, 55 (58.5), 105 (108))
    expect(planSession(p, last('hip_or_wrist'), run.judged, 12, 'A')!.moves.map(m => m.sets[0].weight)).toEqual([90, 55, 105]);
    // the openers themselves don't move
    expect(meetPlan(p, last('back'), run.judged).squat.opener).toBe(100);
  });

  it('item 12: the week 11 floor press warms up from its own weight, never heavier than its working sets', () => {
    const p: Profile = { ...bb, owned: [{ weight: 15, kind: 'pair' }, { weight: 20, kind: 'pair' }, { weight: 25, kind: 'pair' }] };
    const run = runScript(p, { finder: ['easy', 'easy', 'right'], feel: 'right', lastSetReps: 0 }, 1, 10, fresh, at);
    const h = copy(run.history);
    h[h.length - 1] = { ...h[h.length - 1], hurt: 'shoulder' };
    const fp = planSession(p, h, [], 11, 'A')!.moves.find(m => m.movement === 'floor_press')!;
    const work = fp.sets.filter(s => s.kind === 'work').map(s => s.weight!);
    const ups = fp.sets.filter(s => s.kind === 'workup').map(s => s.weight!);
    expect(work).toEqual([25]);
    // 25 × 80% = 20 → her 20s; 25 × 90% = 22.5 → her 20s; never the 45 lb bar
    expect(ups).toEqual([20, 20]);
    // with nothing lighter than the working pair, the work-up is at it
    const only25 = { ...p, owned: [{ weight: 25, kind: 'pair' as const }] };
    const fp2 = planSession(only25, h, [], 11, 'A')!.moves.find(m => m.movement === 'floor_press')!;
    expect(fp2.sets.map(s => s.weight)).toEqual([25, 25, 25]);
  });
});
