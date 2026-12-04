// Part 3: (A) Barbell week 5 session A with the film moved to the bench ("Film a different lift"): the bench offer,
// the bench stage's tap, whatever the squat clip gets on a bench (no rep seen / lost track), the rep marks' CSS on the
// live page, then camera denied. (B) a Home lifter at week 8: the open set ("REP n", Done in the thumb zone) and its
// result.
import * as fs from 'fs';
import { open, probe } from './lib.mjs';
const { b, p, log, save, go, after, shoot } = await open('partB');
const D = new URL('.', import.meta.url).pathname;
const CAM = fs.readFileSync(D + 'cam3.js', 'utf8');
await p.addInitScript({ content: CAM.replace('__CLIP__', '/samples/good-lift-wabba.mp4') });
const step = async () => {
  const free = p.locator('.set-btn[data-done="false"]:not([disabled])').first();
  const right = p.getByRole('button', { name: 'Just right', exact: true });
  const nxt = p.getByRole('button', { name: 'Next', exact: true });
  if (await free.isVisible()) await free.click();
  else if (await right.isVisible() && (await right.getAttribute('aria-pressed')) !== 'true') await right.click();
  else if (await nxt.isVisible()) await nxt.click();
  else return false;
  await p.waitForTimeout(2200); return true;
};
const start = async (name, home, week) => {
  await go('/demo');
  await p.getByLabel('Name on your card').fill(name);
  if (home) await p.locator('.segments label', { hasText: 'Home' }).click();
  await p.getByRole('button', { name: 'Try training' }).click(); await after('Try training');
  await go('/me');
  const later = p.getByRole('button', { name: 'Later week' });
  for (let i = 0; i < 10 && !(await p.getByRole('button', { name: `Jump to week ${week}` }).isVisible()); i++) { await later.click(); await p.waitForTimeout(200); }
  await p.getByRole('button', { name: `Jump to week ${week}` }).click(); await after('Jump');
  log('today: ' + (await p.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 200));
  await p.waitForTimeout(6000);
  await p.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click(); await after('Start session');
  await p.waitForTimeout(1500);
  const warm = p.locator('a, button').filter({ hasText: /^Done warming up$/ }).first(); if (await warm.isVisible()) await warm.click();
  await p.waitForTimeout(800);
};
const offer = p.locator('.sheet-title', { hasText: /^Film your last/ });
const hud = () => p.evaluate(() => { const R = s => { const e = document.querySelector(s); if (!e) return s + ' none'; const r = e.getBoundingClientRect(); return `${s} ${r.left.toFixed(0)}-${r.right.toFixed(0)} y${r.top.toFixed(0)} h${r.height.toFixed(0)} ws=${getComputedStyle(e).whiteSpace}`; }; return [R('.jset .meet-hud-weight'), R('.jset .meet-reps'), R('.jset .try-sound-toggle'), R('.jset .jset-stop'), R('.jset .rec'), 'sw ' + document.documentElement.scrollWidth].join(' | '); });
await start('Lookie P7 home eed', true, 8);
for (let i = 0; i < 14 && !(await offer.isVisible()); i++) { if (!(await step())) break; }
await p.getByRole('button', { name: 'Film my set' }).click();
await p.locator('.jset-stop').waitFor({ timeout: 90_000 }).catch(() => log('home: no Done on the stage'));
await p.locator('.jset .meet-reps').waitFor({ timeout: 60_000 }).catch(() => log('home: no rep counter'));
await p.waitForTimeout(1500);
for (const [w, h] of [[320, 568], [390, 844], [320, 568]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300); log(`home stage ${w}: ` + await hud()); await p.screenshot({ path: `${D}home-stage-${w}-light.png` }); }
await p.setViewportSize({ width: 390, height: 844 });
await p.locator('.jset-stop').click().catch(() => {});
await p.locator('.jset-norep, .jset-line').first().waitFor({ timeout: 90_000 }).catch(() => log('home: no end'));
await p.waitForTimeout(600);
await shoot('home-result', { only: ['320-light', '390-light'] });
save(); await b.close();
