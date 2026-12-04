// B at 8d914ec: the Barbell demo meet to squat 3 (the close sample), all on sample lifts. A per-frame log of the lamps
// and the no-referee line from page load, then the line measured at 320/360/390 light+dark, landscape, and motion off.
import { open } from './lib.mjs';
const { b, p, log, save, go, after } = await open('close');
const D = new URL('.', import.meta.url).pathname;
await p.addInitScript(() => {
  window.__f = []; let last = '';
  const tick = () => {
    const ls = [...document.querySelectorAll('.stage .lamps > *')].map(e => e.className.replace(/\s+/g, '.')).join(' ');
    const n = document.querySelector('.norefline');
    const nr = n ? `${getComputedStyle(n).opacity}` : '-';
    const cc = [...document.querySelectorAll('.stage *')].find(e => e.children.length === 0 && /Too close to call/.test(e.textContent));
    const s = `${ls} | nr ${nr} | close ${cc ? getComputedStyle(cc).opacity : '-'}`;
    if (s !== last) { window.__f.push([Math.round(performance.now()), s]); last = s; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await go('/demo');
await p.getByLabel('Name on your card').fill('Lookie B close');
await p.getByRole('button', { name: 'Start the demo meet' }).click(); await after('start');
for (const w of [320, 360, 375, 387, 390, 393, 399, 400, 430, 1280]) {
  await p.setViewportSize({ width: w, height: w > 1000 ? 800 : 740 }); await p.waitForTimeout(350);
  log(`strip ${w}: ` + await p.evaluate(() => {
    const s = document.querySelector('.demo-strip'); if (!s) return 'none';
    const vis = [...s.querySelectorAll('.demo-strip-long, .demo-strip-short')].filter(e => e.getClientRects().length && e.getBoundingClientRect().width > 2);
    const eb = s.querySelector('.eyebrow'); const lv = s.querySelector('form button, a');
    const r = e => { const b = e.getBoundingClientRect(); return `${b.left.toFixed(1)}-${b.right.toFixed(1)} y${b.top.toFixed(0)}-${b.bottom.toFixed(0)}`; };
    return `shown ${vis.map(e => `"${e.textContent}" ${r(e)}`).join(' + ')} | eyebrow ${r(eb)} sw ${eb.scrollWidth}/${eb.clientWidth} | leave "${lv.textContent}" ${r(lv)} | sr "${s.querySelector('.sr')?.textContent}" | strip ${r(s)} | page sw ${document.documentElement.scrollWidth}`;
  }));
  if ([320, 390, 400].includes(w)) await p.locator('.demo-strip').screenshot({ path: `${D}strip-${w}.png` });
}
await p.setViewportSize({ width: 390, height: 844 });
const btn = n => p.getByRole('button', { name: n, exact: true });
for (let i = 0; i < 90; i++) {
  if (await p.locator('.norefline').count()) { log('norefline up at step ' + i); break; }
  const lbl = (await p.locator('.meet-hud-text .eyebrow').first().innerText().catch(() => '')).trim();
  const vis = await p.locator('button:visible').evaluateAll(bs => bs.map(x => x.innerText.trim() || x.getAttribute('aria-label')).filter(Boolean).slice(0, 12));
  if (i % 4 === 0) log(`step ${i} label "${lbl}" buttons ${JSON.stringify(vis)}`);
  const order = ['OK', 'Go to the platform', 'Use a sample lift instead', 'Declare your next attempt', 'Next: Bench press'];
  let did = false;
  const decl = p.getByRole('button', { name: /^Declare \d+ (lb|kg)$/ }).first();
  if (await decl.isVisible()) { const t = await decl.innerText(); await decl.click({ timeout: 3000 }).catch(() => {}); log(`  clicked ${t}`); await p.waitForTimeout(2500); continue; }
  for (const n of order) { if (await btn(n).isVisible()) { await btn(n).click({ timeout: 3000 }).catch(() => {}); did = true; log(`  clicked ${n}`); break; } }
  if (!did) {
    const sheetBtn = p.locator('[role="dialog"] .try-actions .btn:visible, [role="dialog"] button.btn:visible').first();
    if (await sheetBtn.count()) { const t = await sheetBtn.innerText(); await sheetBtn.click({ timeout: 3000 }).catch(() => {}); log(`  clicked sheet "${t.replace(/\s+/g, ' ')}"`); }
  }
  await p.waitForTimeout(2500);
}
await p.waitForTimeout(3000);
const f = await p.evaluate(() => window.__f);
const i0 = f.findIndex(x => /Too close|close [01]/.test(x[1]) && !/close -/.test(x[1]));
log('frames from the close call:\n' + f.slice(Math.max(0, i0 - 3)).slice(0, 60).map(([t, s]) => `  ${t} ${s}`).join('\n'));
const m = () => p.evaluate(() => {
  const n = document.querySelector('.norefline'); if (!n) return 'NO norefline';
  const r = document.createRange(); r.selectNodeContents(n); const rs = [...r.getClientRects()].filter(x => x.width);
  const c = getComputedStyle(n); const b = n.getBoundingClientRect();
  const lam = document.querySelector('.stage .lamps').getBoundingClientRect();
  const near = [...document.querySelectorAll('.meet-hud-text > *, .meet-hud-weight, .rec, .credit, .command .c, .meet-panel, .platform-panel')].filter(e => e.getClientRects().length && getComputedStyle(e).opacity !== '0').map(e => { const q = e.getBoundingClientRect(); return `${String(e.className).split(' ').slice(-1)} y${q.top.toFixed(0)}-${q.bottom.toFixed(0)}`; }).join(', ');
  return `vw ${innerWidth}x${innerHeight} | "${n.textContent}" lines ${new Set(rs.map(x => Math.round(x.top))).size} text x${Math.min(...rs.map(x => x.left)).toFixed(0)}-${Math.max(...rs.map(x => x.right)).toFixed(0)} y${Math.min(...rs.map(x => x.top)).toFixed(1)}-${Math.max(...rs.map(x => x.bottom)).toFixed(1)} | plate x${b.left.toFixed(0)}-${b.right.toFixed(0)} y${b.top.toFixed(1)}-${b.bottom.toFixed(1)} bg ${c.backgroundColor} r ${c.borderRadius} pad ${c.padding} | ${c.fontSize}/${c.lineHeight} ${c.color} op ${c.opacity} shadow ${c.textShadow} | lamps y${lam.top.toFixed(0)}-${lam.bottom.toFixed(0)} gap ${(b.top - lam.bottom).toFixed(1)} | ${near} | sw ${document.documentElement.scrollWidth}`;
});
for (const [w, h, s] of [[320, 568, 'light'], [360, 640, 'light'], [390, 844, 'light'], [390, 844, 'dark'], [844, 390, 'light'], [1280, 800, 'light'], [1280, 800, 'dark']]) {
  await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: s }); await p.waitForTimeout(500);
  log(`-- ${w}x${h} ${s}\n   ` + await m()); await p.screenshot({ path: `${D}close-${w}x${h}-${s}.png` });
}
// worst case: a white wall behind the line (a white layer under it, inside the stage)
await p.evaluate(() => { const w = document.createElement('div'); w.id = 'lb-white'; w.style.cssText = 'position:absolute;inset:0;background:#fff;z-index:2'; document.querySelector('.meet-app .stage').appendChild(w); });
for (const [w, h] of [[320, 568], [390, 844], [844, 390]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400); log(`-- white ${w}x${h}\n   ` + await m()); await p.screenshot({ path: `${D}close-white-${w}x${h}.png` }); }
await p.evaluate(() => document.getElementById('lb-white').remove());
await p.emulateMedia({ reducedMotion: 'reduce' }); await p.setViewportSize({ width: 390, height: 844 });
log('motion off anim: ' + await p.evaluate(() => getComputedStyle(document.querySelector('.norefline')).animationName));
await p.setViewportSize({ width: 390, height: 844 }); await p.emulateMedia({ colorScheme: 'light' });
log('page text: ' + (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 500));
log('referee links: ' + await p.locator('a[href*="referee"]').count());
save(); await b.close();
