// NerdCider's phase 7 re-check of 3ad5be0 and The Playner's third-fail rulings (Dec 4): the parts the
// DB tests can't reach, checked in the source.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('third fail (3ad5be0)', () => {
  it('the session page offers the bar retry on the dumbbell deadlift, whose lift is null (fail 1)', () => {
    const page = src('web/app/session/[id]/page.tsx');
    expect(page).toContain("barRetryAt: m.barRetry ? finderStart(p, 'deadlift') : null");
    expect(page).not.toContain('m.barRetry && m.lift');
  });

  it('a kept clip switched to the other type deletes the object it replaces (ruling)', () => {
    const route = src('web/app/api/training/[id]/route.ts');
    const done = route.slice(route.indexOf('await keepJudgedClip('));
    expect(done).toMatch(/if \(j\.clipKey && j\.clipKey !== key\) await r2\(\)\.remove\(j\.clipKey\);/);
  });

  it('no id check lets 36 dashes through to a uuid cast (fail 2)', () => {
    for (const p of ['web/lib/training.ts', 'web/lib/cheers.ts', 'web/lib/attempt-state.ts', 'web/lib/uploads.ts', 'web/app/moment/[id]/page.tsx'])
      expect(src(p), p).not.toContain('[0-9a-f-]{36}');
  });

  it('the start race returns the winning row, even one that has finished, never a 500 (ruling)', () => {
    const lib = src('web/lib/training.ts');
    const start = lib.slice(lib.indexOf('export async function startSession'), lib.indexOf('export function planFor'));
    expect(start).toContain('orderBy(desc(sessions.startedAt))');
  });
});

describe('LookieBot at 3ad5be0 (Dec 4)', () => {
  it('the demo strip on /session is the full-width band outside the column (look 5.14a)', () => {
    const page = src('web/app/session/[id]/page.tsx');
    expect(page.indexOf('<DemoStrip />')).toBeLessThan(page.indexOf('<main className="app-main sess-main">'));
  });

  it('the stage HUD keeps the weight and counter top right, on one line (look 5.14b)', () => {
    expect(src('web/app/try.css')).toContain('.try-stagecol .hud .meet-hud-right + .try-sound-toggle { margin-left: 4px; }');
    expect(src('web/app/stage.css')).toMatch(/\.meet-reps \{[^}]*white-space: nowrap/);
  });

  it('"How many did you do?" is a group: focus on the current count, Escape closes, focus back to the set (look 5.8)', () => {
    const r = src('web/components/session-runner.tsx');
    expect(r).toContain('role="group" aria-labelledby="howmany"');
    expect(r).not.toContain('role="dialog" aria-labelledby="howmany"');
    expect(r).toContain("if (e.key === 'Escape')");
    expect(r).toContain('aria-pressed={r === picker.current}');
    expect(r).toContain("querySelector<HTMLButtonElement>('button[aria-pressed=\"true\"]')");
    expect(src('web/app/training.css')).toContain('.reps-pick button[aria-pressed="true"] { box-shadow: 0 0 0 2.5px var(--ink); }');
  });
});
