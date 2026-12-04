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

  it('on training\'s stage the rep counter stays 44/44 and hangs 12 px under the weight (look 5.14b)', () => {
    const css = src('web/app/stage.css');
    expect(css).toContain('.jset .meet-hud-right { position: relative; min-height: 26px; }');
    expect(css).toContain('.jset .meet-reps { position: absolute; top: calc(100% + 12px); right: 0; transform-origin: top right; }');
    expect(css).not.toMatch(/\.meet-reps \{ font-size: (24|34)px/);
  });
  it('with motion off the rep counter has no tick (look 5.14b)', () => {
    const css = src('web/app/stage.css');
    const at = css.indexOf('@media (prefers-reduced-motion: reduce) { .meet-hud-right .meet-reps { animation: none; } }');
    expect(at).toBeGreaterThan(css.indexOf('.meet-reps { white-space: nowrap;'));
  });
});
