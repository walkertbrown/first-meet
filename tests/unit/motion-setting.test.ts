// Plan 5.22 and look 6: her Motion choice ("Follow my phone" / "Less motion" / "Full") decides every motion-off
// rule. The head script resolves it with the phone's setting onto <html data-motion="off|on"> before the first
// paint and again when the phone's setting changes; every stylesheet keys on :root[data-motion="off"] only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyPrefs, effectiveMotion, lessMotion, motionScript } from '@/lib/prefs';

type Choice = 'off' | 'on' | null;
function fakePhone(choice: Choice, reduce: boolean) {
  const store = new Map<string, string>(choice ? [['fm-motion', choice]] : []);
  const listeners: (() => void)[] = [];
  const mq = { get matches() { return reduce; }, addEventListener: (_: string, f: () => void) => listeners.push(f) };
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k),
  });
  vi.stubGlobal('matchMedia', () => mq);
  vi.stubGlobal('window', { matchMedia: () => mq });
  vi.stubGlobal('document', { documentElement: root });
  return { root, setPhone(r: boolean) { reduce = r; listeners.forEach(f => f()); } };
}
afterEach(() => vi.unstubAllGlobals());

const CASES: [Choice, boolean, 'off' | 'on'][] = [
  [null, true, 'off'], [null, false, 'on'], // Follow my phone
  ['off', true, 'off'], ['off', false, 'off'], // Less motion
  ['on', true, 'on'], ['on', false, 'on'], // Full
];

describe('her motion choice and the phone (5.22)', () => {
  it.each(CASES)('choice %s, phone reduce %s → data-motion %s', (choice, reduce, want) => {
    expect(effectiveMotion(choice, reduce)).toBe(want);
    const p = fakePhone(choice, reduce);
    new Function(motionScript.replace(/^<script>|<\/script>$/g, ''))();
    expect(p.root.dataset.motion).toBe(want);
    expect(lessMotion()).toBe(want === 'off');
  });

  it('follows the phone when it changes, only on "Follow my phone"', () => {
    let p = fakePhone(null, false);
    new Function(motionScript)();
    expect(p.root.dataset.motion).toBe('on');
    p.setPhone(true);
    expect(p.root.dataset.motion).toBe('off');
    p = fakePhone('on', false);
    new Function(motionScript)();
    p.setPhone(true);
    expect(p.root.dataset.motion).toBe('on');
  });

  it('applyPrefs sets the resolved value at once, and the phone listener respects her new choice', () => {
    const p = fakePhone(null, true);
    new Function(motionScript)();
    applyPrefs({ motion: 'on', theme: 'system', sound: true });
    expect(p.root.dataset.motion).toBe('on');
    p.setPhone(false); p.setPhone(true);
    expect(p.root.dataset.motion).toBe('on');
    applyPrefs({ motion: 'system', theme: 'system', sound: true });
    expect(p.root.dataset.motion).toBe('off');
    applyPrefs({ motion: 'off', theme: 'system', sound: true });
    p.setPhone(false);
    expect(p.root.dataset.motion).toBe('off');
  });
});

describe('the stylesheets key on data-motion only (look 6)', () => {
  const dir = join(__dirname, '../../web/app');
  const css = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith('.css')).map(f => [f, readFileSync(join(dir, f), 'utf8')]));
  it('no motion rule reads the phone directly', () => {
    for (const [f, s] of Object.entries(css)) expect(s.includes('prefers-reduced-motion'), f).toBe(false);
    expect(css['globals.css']).not.toContain(':not([data-motion="on"])');
  });
  it('commands keep their 900 ms; the end poses are static', () => {
    expect(css['stage.css']).toContain(':root[data-motion="off"] .command .c.on { animation-name: cmd-still !important; animation-duration: 900ms !important;');
    expect(css['stage.css']).toContain(':root[data-motion="off"] .waitline > .wl-out { display: none; }');
    expect(css['try.css']).toContain(':root[data-motion="off"] .turnphone .phone-draw { transform: rotate(-90deg); }');
    expect(css['platform.css']).toContain(':root[data-motion="off"] .cheer-line.leaving { display: none; }');
    expect(css['platform.css']).toContain(':root[data-motion="off"] .best-actions.opening .best-actions-in { overflow: visible; }');
  });
});
