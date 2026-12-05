// B at 1bb6806: the Barbell demo meet at 320x568 to squat 3 (the close sample). Frame log of lamps, the stage line,
// the panel sentence and .result.on; then the split at every listed size, light/dark, white wall, a settled reload,
// motion off.
import { open } from './lib.mjs';
const { b, p, log, save, go, after } = await open('moment3');
const D = new URL('.', import.meta.url).pathname;
await p.setViewportSize({ width: 320, height: 568 });
await p.addInitScript(() => {
  window.__f = []; let last = '';
  const tick = () => {
    const ls = [...document.querySelectorAll('.stage .lamps > *')].map(e => e.className.replace(/\s+/g, '.')).join(' ');
    const n = document.querySelector('.norefline'); const q = document.querySelector('.noref-panel'); const r = document.querySelector('.result');
    const st = document.querySelector('.meet-app .stage'); const rb = document.querySelector('.result'); const nl = document.querySelector('.norefline');
    const s = `${ls} | stage ${st ? Math.round(st.getBoundingClientRect().height) : '-'} | resultbox ${rb ? Math.round(rb.getBoundingClientRect().height) : '-'} | lineY ${nl ? Math.round(nl.getBoundingClientRect().top) + '-' + Math.round(nl.getBoundingClientRect().bottom) : '-'} | line ${n ? getComputedStyle(n).opacity : '-'} | panel ${q ? (+getComputedStyle(q).opacity).toFixed(2) : '-'} | result ${r ? (r.classList.contains('on') ? 'on' : 'off') : '-'}`;
    if (s !== last) { window.__f.push([Math.round(performance.now()), s]); last = s; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await go('/demo');
await p.getByLabel('Name on your card').fill('Lookie B short');
await p.getByRole('button', { name: 'Start the demo meet' }).click(); await after('start');
const btn = n => p.getByRole('button', { name: n, exact: true });
for (let i = 0; i < 600; i++) {
  if (/3 OF 3/i.test(await p.locator('.meet-hud-text').first().innerText().catch(() => '')) && await p.locator('.stage .lamps .lamp.white').count() >= 1) { log('squat 3 white lamp at step ' + i); break; }
  const order = ['OK', 'Go to the platform', 'Use a sample lift instead', 'Declare your next attempt', 'Next: Bench press'];
  let did = false;
  const decl = p.getByRole('button', { name: /^Declare \d+ (lb|kg)$/ }).first();
  if (await decl.isVisible()) { await decl.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(400); continue; }
  for (const n of order) { if (await btn(n).isVisible()) { await btn(n).click({ timeout: 3000 }).catch(() => {}); did = true; if (i % 3 === 0) log(`  step ${i} clicked ${n}`); break; } }
  if (!did) { const sb = p.locator('[role="dialog"] .try-actions .btn:visible, [role="dialog"] button.btn:visible').first(); if (await sb.count()) await sb.click({ timeout: 3000 }).catch(() => {}); }
  await p.waitForTimeout(400);
}
await p.waitForFunction(() => document.querySelectorAll('.stage .lamps .lamp.white').length >= 3, null, { timeout: 20000, polling: 'raf' });
const t3 = await p.evaluate(() => performance.now());
for (let k = 0; k < 8; k++) { const t = await p.evaluate(() => performance.now()); await p.screenshot({ path: `${D}close3-${k}.png` }); log(`shot ${k} at +${Math.round(t - t3)} ms`); }
await p.waitForTimeout(2500);
const f = await p.evaluate(() => window.__f);
let i0 = -1; f.forEach((x, i) => { if (/^lamp\.white lamp\.white lamp\.white /.test(x[1]) && (i === 0 || !/^lamp\.white lamp\.white lamp\.white /.test(f[i-1][1]))) i0 = i; });
log('third lamp at ' + Math.round(t3) + '; frames:\n' + f.slice(Math.max(0, i0 - 2)).slice(0, 70).map(([t, s]) => `  ${t} ${s}`).join('\n'));
await p.waitForTimeout(8000); await p.reload(); await p.waitForTimeout(3000);
const f2 = await p.evaluate(() => window.__f);
log('reload frames:\n' + f2.slice(0, 20).map(([t, s]) => `  ${t} ${s}`).join('\n'));
save(); await b.close();
