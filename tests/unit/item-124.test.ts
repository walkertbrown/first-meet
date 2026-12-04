// CT-ITEM-124 (plan 5.36, look 5.14a and 5.14b): two fixes for 320 px phones.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('CT-ITEM-124', () => {
  it('below 400 px the demo strip reads "DEMO · NOTHING COUNTS"; screen readers keep the full line', () => {
    const strip = src('web/components/demo-strip.tsx');
    expect(strip).toContain('<span className="demo-strip-long" aria-hidden="true">DEMO MEET · NOTHING HERE COUNTS</span>');
    expect(strip).toContain('<span className="sr">Demo meet. Nothing here counts.</span>');
    expect(strip).toContain('<span className="demo-strip-short" aria-hidden="true">DEMO · NOTHING COUNTS</span>');
    const css = src('web/app/demo.css');
    expect(css).toMatch(/\.demo-strip-short \{ display: none; \}/);
    expect(css).toMatch(/@media \(max-width: 399\.98px\) \{\s*\.demo-strip-short \{ display: inline; \}\s*\.demo-strip-long \{ position: absolute;[^}]*clip-path: inset\(50%\)/);
  });

  it('on training\'s stage the rep counter stays 44/44 and hangs 12 px under the weight (look 5.14b)', () => {
    const css = src('web/app/stage.css');
    expect(css).toContain('.jset .meet-hud-right { position: relative; min-height: 26px; }');
    expect(css).toContain('.jset .meet-hud-right .meet-reps { position: absolute; top: calc(100% + 12px); right: 0; transform-origin: top right; }');
    expect(css).toContain('.jset .stage > .meet-reps { display: none; }');
    expect(css).not.toMatch(/\.meet-reps \{ font-size: (24|34)px/);
  });
  it('in landscape training\'s counter takes the meet\'s place, under the command (look 5.14b, LookieBot Dec 4)', () => {
    const tsx = src('web/components/judged-set.tsx');
    expect(tsx.indexOf('className="meet-reps num"', tsx.indexOf('<div className="command"'))).toBeGreaterThan(0);
    expect(src('web/app/try.css')).toMatch(/@container \(orientation: landscape\) \{[^@]*\.command, \.stage > \.meet-reps \{ --cmd-size:[^@]*\.jset \.stage > \.meet-reps \{ display: block; \}\s*\.jset \.meet-hud-right \.meet-reps \{ display: none; \}/);
  });
  it('with motion off the rep counter has no tick (look 5.14b)', () => {
    const css = src('web/app/stage.css');
    const at = css.indexOf('@media (prefers-reduced-motion: reduce) { .stage .meet-reps { animation: none; } }');
    expect(at).toBeGreaterThan(css.indexOf('.meet-reps { white-space: nowrap;'));
    expect(css).not.toContain('.meet-hud-right .meet-reps { animation: none; }');
  });
  it('the meet\'s counter sits centred under the command words, 16 px under its line box, out of the HUD (look 5.14b, Dec 4)', () => {
    const tsx = src('web/components/meet-attempt.tsx');
    const right = tsx.slice(tsx.indexOf('<div className="meet-hud-right">'), tsx.indexOf('try-sound-toggle'));
    expect(right).not.toContain('meet-reps');
    const cmd = tsx.indexOf('<div className="command" aria-live="assertive">');
    const reps = tsx.indexOf('className="meet-reps num"');
    expect(reps).toBeGreaterThan(cmd);
    expect(reps).toBeLessThan(tsx.indexOf('<div className={`spotstack'));
    const css = src('web/app/stage.css');
    expect(css).toContain('.stage { --cmd-size: clamp(56px, calc((100cqw - 40px) / 4.6), 112px); }');
    expect(css).toMatch(/\.command \.c \{[^}]*font-size: var\(--cmd-size\); line-height: \.95;/);
    expect(css).toMatch(/\.stage > \.meet-reps \{ position: absolute; left: 0; right: 0; padding: 0 16px; text-align: center; z-index: 4; pointer-events: none;\s+top: calc\(41% \+ \.475 \* var\(--cmd-size\) \+ 16px\); transform-origin: center top; text-shadow: 0 2px 0 rgb\(0 0 0 \/ \.35\), 0 0 40px rgb\(0 0 0 \/ \.6\); \}/);
    const tryCss = src('web/app/try.css');
    expect(tryCss).toContain('.command, .stage > .meet-reps { --cmd-size: clamp(56px, min(calc((100cqw - 40px) / 4.6), 30cqh), 112px); }');
    expect(tryCss).toContain('.command .c:not(.soft) { font-size: var(--cmd-size); }');
  });
});
