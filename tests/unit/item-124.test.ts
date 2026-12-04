// CT-ITEM-124 (plan 5.36, look 5.14a and 5.14b): two fixes for 320 px phones.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('CT-ITEM-124', () => {
  it('under 360 px the demo strip reads "DEMO · NOTHING COUNTS"; screen readers keep the full line', () => {
    const strip = src('web/components/demo-strip.tsx');
    expect(strip).toContain('<span className="demo-strip-long">DEMO MEET · NOTHING HERE COUNTS</span>');
    expect(strip).toContain('<span className="demo-strip-short" aria-hidden="true">DEMO · NOTHING COUNTS</span>');
    const css = src('web/app/demo.css');
    expect(css).toMatch(/\.demo-strip-short \{ display: none; \}/);
    expect(css).toMatch(/@media \(max-width: 359\.98px\) \{\s*\.demo-strip-short \{ display: inline; \}\s*\.demo-strip-long \{ position: absolute;[^}]*clip-path: inset\(50%\)/);
  });

  it('under 360 px the stage rep counter steps down, scoped so a later chunk of stage.css cannot undo it', () => {
    expect(src('web/app/stage.css')).toMatch(/@media \(max-width: 359\.98px\) \{ \.meet-hud-right \.meet-reps \{ font-size: \d+px; line-height: \d+px; \} \}/);
  });
});
