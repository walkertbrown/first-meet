// Part 4: camera denied on the judged set: a week 1 demo lifter, step to the offer, the camera refuses, "Film my set".
import * as fs from 'fs';
import { open, probe } from './lib.mjs';
const { b, p, log, save, go, after, shoot } = await open('part4');
const D = new URL('.', import.meta.url).pathname;
await p.addInitScript({ content: 'window.__deny = true;\n' + fs.readFileSync(D + 'cam3.js', 'utf8').replace('__CLIP__', '/samples/good-lift-wabba.mp4') });
await go('/demo');
await p.getByLabel('Name on your card').fill('Lookie P7 deny');
await p.getByRole('button', { name: 'Try training' }).click(); await after('Try training');
await go('/me');
for (let i = 0; i < 6 && !(await p.getByRole('button', { name: 'Jump to week 5' }).isVisible()); i++) { await p.getByRole('button', { name: 'Later week' }).click(); await p.waitForTimeout(200); }
await p.getByRole('button', { name: 'Jump to week 5' }).click(); await after('Jump');
await p.waitForTimeout(6000);
await p.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click(); await after('Start session');
await p.waitForTimeout(1500);
const warm = p.locator('a, button').filter({ hasText: /^Done warming up$/ }).first(); if (await warm.isVisible()) await warm.click();
await p.waitForTimeout(800);
const offer = p.locator('.sheet-title', { hasText: /^Film your last/ });
for (let i = 0; i < 30 && !(await offer.isVisible()); i++) {
  const free = p.locator('.set-btn[data-done="false"]:not([disabled])').first();
  const nxt = p.getByRole('button', { name: 'Next', exact: true });
  const maybe = p.getByRole('button', { name: 'Maybe', exact: true });
  const right = p.getByRole('button', { name: 'Just right', exact: true });
  if (await free.isVisible()) await free.click();
  else if (await maybe.isVisible() && (await maybe.getAttribute('aria-pressed')) !== 'true') await maybe.click();
  else if (await right.isVisible() && (await right.getAttribute('aria-pressed')) !== 'true') await right.click();
  else if (await nxt.isVisible()) await nxt.click();
  else { log('stuck ' + JSON.stringify(await p.locator('main button').allInnerTexts())); break; }
  await p.waitForTimeout(2200);
}
log('offer: ' + await offer.innerText().catch(() => 'none'));
await p.getByRole('button', { name: 'Film my set' }).click(); await p.waitForTimeout(2500);
await shoot('denied', { full: false, only: ['320-light', '390-light', '390-dark', '1280-light'] });
await p.getByRole('button', { name: 'Try again' }).click().catch(() => log('no Try again')); await p.waitForTimeout(2000);
log('after try again: ' + (await p.locator('.jset, main').first().innerText()).replace(/\s+/g, ' ').slice(0, 160));
// the small marks on Session done (item 8): the build's own markup from done/page.tsx, on a live page with training.css
await p.evaluate(() => {
  const u = document.createElement('ul'); u.className = 'lifted'; u.id = 'lb-marks'; u.style.cssText = 'position:fixed;left:0;right:0;top:120px;z-index:99;background:var(--chalk);padding:0 20px;margin:0;list-style:none';
  u.innerHTML = '<li><span>Bench press · 5 × 75 lb</span><span class="mini-marks" role="img" aria-label="4 of 5 reps back up">' + [1,1,0,1,1].map(x => `<span class="mini-mark${x ? ' up' : ''}"></span>`).join('') + '</span></li><li><span>Squat · 5 × 115 lb</span><span class="mini-lamps" role="img"><span class="mini-lamp white"></span><span class="mini-lamp white"></span><span class="mini-lamp white"></span></span></li>';
  document.body.appendChild(u);
});
for (const s of ['light', 'dark']) { await p.emulateMedia({ colorScheme: s }); await p.waitForTimeout(300); log(s + ' ' + await probe(p).then(t => t.split('\n').filter(l => /mini-/.test(l)).join(' / '))); await p.locator('#lb-marks').screenshot({ path: `${D}marks-done-390-${s}.png` }); }
save(); await b.close();
