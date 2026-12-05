// B at 1bb6806: the Barbell demo meet at 320x568 to squat 3 (the close sample). Frame log of lamps, the stage line,
// the panel sentence and .result.on; then the split at every listed size, light/dark, white wall, a settled reload,
// motion off.
import { open } from './lib.mjs';
const { b, p, log, save, go, after } = await open('fresh640');
const D = new URL('.', import.meta.url).pathname;
await p.setViewportSize({ width: 320, height: 568 });
await p.addInitScript(() => {
  window.__f = []; let last = '';
  const tick = () => {
    const ls = [...document.querySelectorAll('.stage .lamps > *')].map(e => e.className.replace(/\s+/g, '.')).join(' ');
    const n = document.querySelector('.norefline'); const q = document.querySelector('.noref-panel'); const r = document.querySelector('.result');
    const st = document.querySelector('.meet-app .stage');
    const s = `${ls} | stage ${st ? Math.round(st.getBoundingClientRect().height) : '-'} | line ${n ? getComputedStyle(n).opacity : '-'} | panel ${q ? (+getComputedStyle(q).opacity).toFixed(2) : '-'} | result ${r ? (r.classList.contains('on') ? 'on' : 'off') : '-'}`;
    if (s !== last) { window.__f.push([Math.round(performance.now()), s]); last = s; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await go('/demo');
await p.getByLabel('Name on your card').fill('Lookie B short');
await p.getByRole('button', { name: 'Start the demo meet' }).click(); await after('start');
const btn = n => p.getByRole('button', { name: n, exact: true });
for (let i = 0; i < 90; i++) {
  if (await p.locator('.noref-panel, .norefline').count()) { log('no-referee up at step ' + i); break; }
  const order = ['OK', 'Go to the platform', 'Use a sample lift instead', 'Declare your next attempt', 'Next: Bench press'];
  let did = false;
  const decl = p.getByRole('button', { name: /^Declare \d+ (lb|kg)$/ }).first();
  if (await decl.isVisible()) { await decl.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(2500); continue; }
  for (const n of order) { if (await btn(n).isVisible()) { await btn(n).click({ timeout: 3000 }).catch(() => {}); did = true; if (i % 3 === 0) log(`  step ${i} clicked ${n}`); break; } }
  if (!did) { const sb = p.locator('[role="dialog"] .try-actions .btn:visible, [role="dialog"] button.btn:visible').first(); if (await sb.count()) await sb.click({ timeout: 3000 }).catch(() => {}); }
  await p.waitForTimeout(2500);
}
await p.waitForTimeout(3000);
const f = await p.evaluate(() => window.__f);
const i0 = f.findIndex(x => /panel [0-9]|line [0-9]/.test(x[1]));
log('frames around the close call:\n' + f.slice(Math.max(0, i0 - 8)).slice(0, 40).map(([t, s]) => `  ${t} ${s}`).join('\n'));
const m = () => p.evaluate(() => {
  const R = e => { const q = e.getBoundingClientRect(); return `y${q.top.toFixed(1)}-${q.bottom.toFixed(1)}`; };
  const st = document.querySelector('.meet-app .stage'); const sb = st.getBoundingClientRect();
  const lam = document.querySelector('.stage .lamps').getBoundingClientRect();
  const cr = document.querySelector('.credit'); const crb = cr && cr.getClientRects().length ? cr.getBoundingClientRect() : null;
  let out = `vw ${innerWidth}x${innerHeight} | stage ${sb.height.toFixed(0)} tall ${R(st)} | lamps ${R(document.querySelector('.stage .lamps'))} | credit ${crb ? R(cr) : '-'}`;
  const n = document.querySelector('.norefline');
  if (n) { const r = document.createRange(); r.selectNodeContents(n); const rs = [...r.getClientRects()].filter(x => x.width); const b = n.getBoundingClientRect(); const c = getComputedStyle(n);
    out += `\n   LINE "${n.textContent}" lines ${new Set(rs.map(x => Math.round(x.top))).size} plate x${b.left.toFixed(0)}-${b.right.toFixed(0)} ${R(n)} op ${c.opacity} bg ${c.backgroundColor} | under lamps ${(b.top - lam.bottom).toFixed(1)} | above credit ${crb ? (crb.top - b.bottom).toFixed(1) : '-'} | above stage bottom ${(sb.bottom - b.bottom).toFixed(1)} | over credit x? ${crb ? (b.bottom > crb.top && b.top < crb.bottom) : '-'}`; } else out += '\n   LINE none';
  const q = document.querySelector('.noref-panel');
  if (q) { const r = document.createRange(); r.selectNodeContents(q); const rs = [...r.getClientRects()].filter(x => x.width); const c = getComputedStyle(q); const h2 = q.closest('.result').querySelector('h2'); const hb = h2.getBoundingClientRect(); const qb = q.getBoundingClientRect();
    const nx = q.nextElementSibling; const nb = nx ? nx.getBoundingClientRect() : null;
    const hr = document.createRange(); hr.selectNodeContents(h2); const hrs = [...hr.getClientRects()].filter(x => x.width);
    out += `\n   PANEL "${q.textContent}" lines ${new Set(rs.map(x => Math.round(x.top))).size} x${Math.min(...rs.map(x => x.left)).toFixed(0)}-${Math.max(...rs.map(x => x.right)).toFixed(0)} ${R(q)} | ${c.fontSize}/${c.lineHeight} ${c.fontFamily.split(',')[0]} ${c.fontWeight} ${c.color} bg ${c.backgroundColor} op ${c.opacity} | under h2 box ${(qb.top - hb.bottom).toFixed(1)} (h2 text bottom ${Math.max(...hrs.map(x => x.bottom)).toFixed(1)}) | next ${nx ? nx.className + ' "' + nx.textContent.slice(0, 30) + '" gap ' + (nb.top - qb.bottom).toFixed(1) : '-'} | sr: ${[...q.closest('.result').querySelectorAll('.sr')].map(e => '"' + e.textContent + '"').join(' ')} | panel aria-hidden ${q.getAttribute('aria-hidden')}`; } else out += '\n   PANEL none';
  return out + ` | sw ${document.documentElement.scrollWidth}`;
});
log('-- settled 320x568\n   ' + await m());
await p.setViewportSize({ width: 320, height: 640 }); await p.waitForTimeout(700);
log('-- resized to 320x640\n   ' + await m());
await p.waitForTimeout(8000); await p.reload(); await p.waitForTimeout(3500);
log('reload frames at 320x640:\n' + (await p.evaluate(() => window.__f)).slice(0, 12).map(([t, s]) => `  ${t} ${s}`).join('\n'));
log('-- fresh load 320x640\n   ' + await m()); await p.screenshot({ path: `${D}fresh-320x640.png` });
await p.setViewportSize({ width: 320, height: 568 }); await p.waitForTimeout(8000); await p.reload(); await p.waitForTimeout(3500);
log('reload frames at 320x568:\n' + (await p.evaluate(() => window.__f)).slice(0, 12).map(([t, s]) => `  ${t} ${s}`).join('\n'));
log('referee links: ' + await p.locator('a[href*="referee"]').count());
save(); await b.close();
