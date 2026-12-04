// Part 3: (A) Barbell week 5 session A with the film moved to the bench ("Film a different lift"): the bench offer,
// the bench stage's tap, whatever the squat clip gets on a bench (no rep seen / lost track), the rep marks' CSS on the
// live page, then camera denied. (B) a Home lifter at week 8: the open set ("REP n", Done in the thumb zone) and its
// result.
import * as fs from 'fs';
import { open, probe } from './lib.mjs';
const { b, p, log, save, go, after, shoot } = await open('part3');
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

// (A) the bench
await start('Lookie P7 bench', false, 5);
for (let i = 0; i < 12 && !(await offer.isVisible()); i++) await step();
await p.getByRole('button', { name: 'Film a different lift' }).click(); await p.waitForTimeout(300);
log('others: ' + JSON.stringify(await p.locator('.choice-btns .choice-btn').allInnerTexts()));
await p.locator('.choice-btns .choice-btn', { hasText: /bench/i }).first().click(); await p.waitForTimeout(1500);
for (let i = 0; i < 25 && !(await offer.isVisible()); i++) { if (!(await step())) { log('A stuck'); break; } }
await shoot('offer-bench', { only: ['390-light', '1280-dark'] });
await p.getByRole('button', { name: 'Film my set' }).click();
const t0 = Date.now();
for (const ms of [3000, 9000]) { await p.waitForTimeout(Math.max(0, ms - (Date.now() - t0))); await p.screenshot({ path: `${D}bench-stage-${ms}.png` }); log(`bench stage @${ms}: ` + (await p.locator('.jset').innerText().catch(() => '-')).replace(/\s+/g, ' ').slice(0, 200)); }
const tap = p.locator('.tap-target'); if (await tap.count()) { const bx = await tap.boundingBox(); await p.mouse.click(bx.x + bx.width / 2, bx.y + bx.height * 0.4); log('tapped'); }
await p.waitForTimeout(4000); await p.screenshot({ path: `${D}bench-stage-tapped.png` });
await p.locator('.jset-norep, .jset-line').first().waitFor({ timeout: 150_000 }).catch(() => log('bench: no end in 150 s'));
log('bench end after ' + Math.round((Date.now() - t0) / 1000) + ' s: ' + (await p.locator('.jset').innerText().catch(() => '-')).replace(/\s+/g, ' ').slice(0, 200));
await shoot('bench-end', { full: false, only: ['320-light', '390-light', '390-dark', '1280-light'] });
// the rep marks' CSS on this page: the build's own markup (judged-set.tsx 480–481), back up / not back up
await p.evaluate(() => {
  const w = document.createElement('div'); w.className = 'jset jset-done'; w.id = 'lb-marks';
  w.innerHTML = '<div class="jset-result"><ul class="rep-marks">' + [1, 1, 0, 1, 1].map(u => `<li class="rep-mark${u ? ' up' : ''}"></li>`).join('') + '</ul><p class="sheet-title jset-line">4 of 5 reps with white lights.</p><p class="small jset-small">Rep 3 didn’t come back up.</p></div>';
  document.body.appendChild(w);
});
await p.waitForTimeout(500);
log('marks probe (injected build markup):\n   ' + await probe(p));
for (const s of ['light', 'dark']) { await p.emulateMedia({ colorScheme: s }); await p.waitForTimeout(300); await p.locator('#lb-marks .jset-result').screenshot({ path: `${D}marks-css-390-${s}.png` }); }
await p.emulateMedia({ colorScheme: 'light' });
await p.evaluate(() => document.getElementById('lb-marks').remove());
// camera denied: "Film again" with the camera refusing
await p.evaluate(() => { window.__deny = true; });
const again = p.getByRole('button', { name: 'Film again' });
if (await again.isVisible()) { await again.click(); await p.waitForTimeout(2500); await shoot('denied', { full: false, only: ['320-light', '390-light', '390-dark', '1280-light'] }); }
else log('no "Film again" to reach camera denied from');
save();
// back from denied, finish the session: Session done with the judged bench's small marks (NerdCider item 8)
await p.evaluate(() => { window.__deny = false; });
for (const nm of ['Done', 'Not now', 'Skip filming']) { const x = p.getByRole('button', { name: nm, exact: true }); if (await x.isVisible().catch(() => false)) { await x.click(); await p.waitForTimeout(2500); break; } }
for (let i = 0; i < 40 && !(await p.locator('#hurt-q').isVisible()); i++) { const nt = p.getByRole('button', { name: 'Not today', exact: true }); if (await nt.isVisible()) { await nt.click(); await p.waitForTimeout(2200); continue; } if (!(await step())) { log('A2 stuck: ' + JSON.stringify(await p.locator('main button').evaluateAll(bs => bs.map(x => x.innerText.trim())))); break; } }
if (await p.locator('#hurt-q').isVisible()) {
  const fin = p.getByRole('button', { name: 'Finish session' });
  if (await fin.isDisabled()) { const no = p.locator('.choice-btn', { hasText: /^(No|Nothing|All good)/ }).first(); if (await no.count()) await no.click(); else await p.locator('.choice-btn').last().click(); await p.waitForTimeout(300); }
  await fin.click(); await p.waitForTimeout(4000);
  const cont = p.getByRole('button', { name: /^Continue/ }); if (await cont.isVisible()) await cont.click();
  await after('to done (bench)');
  await shoot('done-bench', { only: ['320-light', '390-light', '390-dark', '1280-light'] });
}
save();

// (B) Home, week 8: the open set
await p.evaluate(() => { window.__deny = false; });
await start('Lookie P7 home', true, 8);
await shoot('today-home-w8', { only: ['390-light'] });
for (let i = 0; i < 14 && !(await offer.isVisible()); i++) { if (!(await step())) break; }
await shoot('offer-home', { only: ['390-light'] });
await p.getByRole('button', { name: 'Film my set' }).click();
await p.locator('.jset-stop').waitFor({ timeout: 90_000 }).catch(() => log('home: no Done on the stage'));
await p.waitForTimeout(9000);
log('home stage: ' + (await p.locator('.jset').innerText().catch(() => '-')).replace(/\s+/g, ' ').slice(0, 200));
await shoot('home-stage', { full: false, only: ['320-light', '390-light', '1280-light'] });
await p.locator('.jset-stop').click().catch(() => {});
await p.locator('.jset-norep, .jset-line').first().waitFor({ timeout: 90_000 }).catch(() => log('home: no end'));
await p.waitForTimeout(600);
await shoot('home-result', { only: ['390-light', '390-dark'] });
save(); await b.close();
