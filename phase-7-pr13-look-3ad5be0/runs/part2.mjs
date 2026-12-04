// Part 2: a new "Try training" lifter, Me → "Jump to week 5", session A: squat sets → the judged-set offer → "Film my
// set" with the stand-in camera (the good sample squat, from the repo) → the stage → the result → "Keep this clip" →
// Done → the rest of the session → "Anything hurt?" → Session done → Progress.
import * as fs from 'fs';
import { open } from './lib.mjs';
const { b, p, log, save, go, after, shoot } = await open('part2');
const CAM = fs.readFileSync(new URL('./cam.js', import.meta.url), 'utf8');
await p.addInitScript({ content: CAM.replace('__CLIP__', '/samples/good-lift-wabba.mp4') });

await go('/demo');
await p.getByLabel('Name on your card').fill('Lookie P7 two');
await p.getByRole('button', { name: 'Try training' }).click(); await after('Try training');
await go('/me');
const later = p.getByRole('button', { name: 'Later week' });
for (let i = 0; i < 6 && !(await p.getByRole('button', { name: 'Jump to week 5' }).isVisible()); i++) { await later.click(); await p.waitForTimeout(200); }
await p.getByRole('button', { name: 'Jump to week 5' }).click();
await p.waitForTimeout(400); log('jumping label: ' + await p.locator('form .btn').innerText().catch(() => '-') + ' op ' + await p.locator('form .btn').evaluate(e => getComputedStyle(e).opacity).catch(() => '-'));
await after('Jump');
await shoot('today-w5', { only: ['390-light', '1280-dark'] });
await p.waitForTimeout(6000);
await p.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click(); await after('Start session');
await p.waitForTimeout(1500);
const warm = p.locator('a, button').filter({ hasText: /^Done warming up$/ }).first(); if (await warm.isVisible()) await warm.click();
await p.waitForTimeout(800);

const offer = p.locator('.sheet-title', { hasText: /^Film your last/ });
for (let i = 0; i < 12 && !(await offer.isVisible()); i++) {
  if (i === 1) await shoot('sess-w5-set1', { only: ['390-light', '390-dark'] });
  await p.locator('.set-btn[data-done="false"]:not([disabled])').first().click(); await p.waitForTimeout(2500);
}
await shoot('offer');
await p.getByRole('button', { name: 'Film a different lift' }).click().catch(() => {}); await p.waitForTimeout(300);
await shoot('offer-others', { only: ['390-light'] });
await p.getByRole('button', { name: 'Film my set' }).click();
const t0 = Date.now();
for (const ms of [1500, 6000, 15000]) { await p.waitForTimeout(ms - (Date.now() - t0) > 0 ? ms - (Date.now() - t0) : 0); await p.screenshot({ path: `${D()}stage-${ms}.png` }); log(`stage @${ms}: ` + await p.locator('.jset').innerText().catch(() => '-').then(s => s.replace(/\s+/g, ' ').slice(0, 160))); }
await p.locator('.jset-line').waitFor({ timeout: 4 * 60_000 });
await p.waitForTimeout(600);
log('result after ' + Math.round((Date.now() - t0) / 1000) + ' s');
await shoot('result');
const keep = p.getByRole('button', { name: 'Keep this clip' });
if (await keep.count()) {
  await keep.click(); await p.waitForTimeout(150);
  log('keeping: ' + await p.locator('.jset-kept').innerText().catch(() => '-')); await p.screenshot({ path: `${D()}result-keeping-390.png` });
  await p.locator('.jset-kept', { hasText: /kept|Couldn/ }).waitFor({ timeout: 60_000 }).catch(() => {});
  log('kept: ' + await p.locator('.jset-kept').innerText().catch(() => '-'));
  await shoot('result-kept', { only: ['390-light', '390-dark'] });
}
await p.getByRole('button', { name: 'Done', exact: true }).click(); await p.waitForTimeout(2500);
await shoot('sess-after-film', { only: ['390-light'] });

for (let i = 0; i < 40; i++) {
  if (await p.locator('#hurt-q').isVisible()) break;
  const free = p.locator('.set-btn[data-done="false"]:not([disabled])').first();
  const right = p.getByRole('button', { name: 'Just right', exact: true });
  const nxt = p.getByRole('button', { name: 'Next', exact: true });
  const not = p.getByRole('button', { name: 'Not today', exact: true });
  if (await not.isVisible()) await not.click();
  else if (await free.isVisible()) await free.click();
  else if (await right.isVisible() && (await right.getAttribute('aria-pressed')) !== 'true') { await right.click(); }
  else if (await nxt.isVisible()) { await nxt.click(); }
  else { log('stuck: ' + JSON.stringify(await p.locator('main button').evaluateAll(bs => bs.map(x => x.innerText.trim())))); break; }
  await p.waitForTimeout(2200);
  if (i === 3) await shoot('sess-feel', { only: ['390-light'] });
}
await shoot('hurt', { only: ['320-light', '390-light', '390-dark', '1280-light'] });
await p.getByRole('button', { name: 'Knee' }).click(); await p.waitForTimeout(300);
await shoot('hurt-picked', { only: ['390-light', '390-dark'] });
await p.getByRole('button', { name: 'Finish session' }).click(); await p.waitForTimeout(150);
log('finishing: ' + await p.locator('main .btn').first().innerText().catch(() => '-'));
await p.waitForTimeout(4000);
await shoot('hurt-after', { only: ['390-light'] });
const cont = p.getByRole('button', { name: /^Continue/ }); if (await cont.isVisible()) { await cont.click(); }
await after('to done');
await shoot('done');
await go('/progress');
await shoot('progress');
save(); await b.close();
function D() { return new URL('.', import.meta.url).pathname; }
