// B at 8d914ec: training's counter (Home, an open set at week 8 and a counted set at week 3) in landscape and portrait.
// The counter's text is set to the longest ("REP 20" / "20 / 20") and a held "SQUAT!" is put in the command for the
// measure; everything else is the live page.
import * as fs from 'fs';
import { open } from './lib.mjs';
const { b, p, log, save, go, after } = await open('land2');
const D = new URL('.', import.meta.url).pathname;
await p.addInitScript({ content: fs.readFileSync(D + 'cam3.js', 'utf8').replace('__CLIP__', '/samples/good-lift-wabba.mp4') });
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
const start = async (name, week) => {
  await go('/demo');
  await p.getByLabel('Name on your card').fill(name);
  await p.locator('.segments label', { hasText: 'Home' }).click();
  await p.getByRole('button', { name: 'Try training' }).click(); await after('Try training');
  await go('/me');
  const later = p.getByRole('button', { name: 'Later week' });
  const earlier = p.getByRole('button', { name: 'Earlier week' });
  for (let i = 0; i < 12 && !(await p.getByRole('button', { name: `Jump to week ${week}` }).isVisible()); i++) { await later.click(); await p.waitForTimeout(200); }
  await p.getByRole('button', { name: `Jump to week ${week}` }).click(); await after('Jump');
  await p.waitForTimeout(6000);
  await p.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click(); await after('Start session');
  await p.waitForTimeout(1500);
  const warm = p.getByText('Done warming up', { exact: true }).last();
  await warm.waitFor({ timeout: 20000 }).catch(() => {});
  log('warm-up control: ' + await warm.evaluate(e => `${e.tagName} ${e.getAttribute('role')} ${e.className}`).catch(() => 'none'));
  await warm.click({ timeout: 10000 }).catch(e => log('warm click failed ' + e.message.slice(0, 80)));
  await p.waitForTimeout(2000);
};
const offer = p.locator('.sheet-title', { hasText: /^Film your last/ });
const measure = (txt) => p.evaluate((txt) => {
  const st = document.querySelector('.jset .stage'); const sr = st.getBoundingClientRect();
  const cmd = st.querySelector('.command');
  let c = cmd.querySelector('.c');
  if (!c || !c.dataset.lb) { cmd.innerHTML = ''; c = document.createElement('span'); c.className = 'c hold'; c.dataset.lb = '1'; c.textContent = 'SQUAT!'; c.style.animation = 'none'; c.style.opacity = '1'; cmd.appendChild(c); }
  const all = [...document.querySelectorAll('.jset .meet-reps')];
  for (const e of all) e.firstChild ? (e.firstChild.textContent = txt) : (e.textContent = txt);
  const vis = all.filter(e => getComputedStyle(e).display !== 'none' && e.getClientRects().length);
  const R = e => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, t: q.top, b: q.bottom }; };
  const TB = e => { const rg = document.createRange(); rg.selectNodeContents(e); const rs = [...rg.getClientRects()].filter(x => x.width); return { l: Math.min(...rs.map(x => x.left)), r: Math.max(...rs.map(x => x.right)), t: Math.min(...rs.map(x => x.top)), b: Math.max(...rs.map(x => x.bottom)), n: new Set(rs.map(x => Math.round(x.top))).size }; };
  const f = o => `x${o.l.toFixed(1)}-${o.r.toFixed(1)} y${o.t.toFixed(1)}-${o.b.toFixed(1)}`;
  const ov = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  const L = [`vw ${innerWidth}x${innerHeight} stage ${sr.width.toFixed(0)}x${sr.height.toFixed(0)} at y${sr.top.toFixed(0)} | counters ${all.length} shown ${vis.length} (${vis.map(e => e.parentElement.className).join(',')})`];
  for (const e of vis) {
    const cs = getComputedStyle(e); const box = R(e); const tb = TB(e); const lb = R(c); const ct = TB(c);
    L.push(`counter "${e.textContent}" box ${f(box)} text ${f(tb)} lines ${tb.n} | ${cs.fontSize}/${cs.lineHeight} ${cs.fontWeight} ${cs.fontStretch} ${cs.color} shadow ${cs.textShadow.slice(0, 50)} origin ${cs.transformOrigin} anim ${cs.animationName} | cmd line box ${f(lb)} text ${f(ct)} size ${getComputedStyle(c).fontSize} | gap from line box ${(box.t - lb.b).toFixed(1)}, from text ${(tb.t - ct.b).toFixed(1)}`);
    const others = [...document.querySelectorAll('.jset .hud *, .jset .rec, .jset .jset-stop, .jset .spotparts, .jset .spotline, .jset .jset-slow, .jset .credit, .jset .tapwords, .jset .turnphone')].filter(o => o !== e && !o.contains(e) && !e.contains(o) && o.getClientRects().length && getComputedStyle(o).opacity !== '0' && getComputedStyle(o).visibility !== 'hidden');
    const hits = others.filter(o => ov(R(o), tb) || ov(R(o), box)).map(o => `${o.tagName}.${o.className?.baseVal ?? o.className} ${f(R(o))}`);
    L.push('  overlaps: ' + (hits.length ? hits.join(' | ') : 'none') + ` | inside stage ${box.l >= sr.left && box.r <= sr.right && box.b <= sr.bottom}`);
    const near = others.filter(o => /rec|jset-stop|spotparts|meet-hud-right|meet-hud-text|close/.test(String(o.className))).map(o => `${String(o.className).split(' ')[0]} ${f(R(o))}`);
    L.push('  near: ' + near.join(' | '));
  }
  L.push(`sw ${document.documentElement.scrollWidth}/${innerWidth}`);
  return L.join('\n   ');
}, txt);
const sizes = [[740, 360], [640, 360], [320, 568], [390, 844], [844, 390]];
const sweep = async (tag, txt) => {
  for (const [w, h] of sizes) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(350);
    if (!(await p.locator('.jset .stage').count())) { log(`${tag} ${w}x${h}: no stage`); continue; }
    log(`-- ${tag} ${w}x${h}\n   ` + await measure(txt)); await p.screenshot({ path: `${D}${tag}-${w}x${h}.png` });
  }
  await p.emulateMedia({ reducedMotion: 'reduce' }); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400);
  log(`${tag} motion off anim: ` + await p.evaluate(() => [...document.querySelectorAll('.jset .meet-reps')].map(e => getComputedStyle(e).display + ' ' + getComputedStyle(e).animationName).join(' ; ')));
  await p.emulateMedia({ reducedMotion: 'no-preference' }); await p.setViewportSize({ width: 390, height: 844 });
};
const film = async (tag, txt) => {
  for (let i = 0; i < 30 && !(await offer.isVisible()); i++) { if (!(await step())) { log(tag + ' stuck at ' + i + ': ' + (await p.locator('main').innerText().catch(() => '-')).replace(/\s+/g, ' ').slice(0, 300) + ' | buttons ' + JSON.stringify(await p.locator('button:visible').allInnerTexts())); await p.screenshot({ path: D + tag + '-stuck.png' }); break; } }
  await p.getByRole('button', { name: 'Film my set' }).click();
  await p.locator('.jset .meet-reps').first().waitFor({ state: 'attached', timeout: 120_000 }).catch(() => log(tag + ': no counter in 120 s'));
  await p.waitForTimeout(1500);
  log(tag + ' stage: ' + (await p.locator('.jset').innerText().catch(() => '-')).replace(/\s+/g, ' ').slice(0, 200));
  await sweep(tag, txt);
  save();
};
await start('Lookie B land2', 3); await film('counted', '20 / 20');
save(); await b.close();
