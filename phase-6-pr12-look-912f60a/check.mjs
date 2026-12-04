// Phase 6 (PR #12 at 912f60a) live on staging: /live 1 px sweep in 7 zones, /platform in 6 zones, /rules.
import * as fs from 'fs';
import { chromium } from '/home/walker/.browser-kit/node_modules/playwright/index.mjs';
const D = new URL('.', import.meta.url).pathname, base = 'https://first-meet-web-staging.onrender.com';
const out = []; const log = s => { out.push(s); console.log(s); }; const save = () => fs.writeFileSync(D + 'check.txt', out.join('\n'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const b = await chromium.launch({ channel: 'chromium' });
const edge = async p => { if (await p.getByText('Performing security verification').count()) { log('EDGE ' + p.url()); save(); await b.close(); process.exit(1); } };
const heightsInit = () => { window.__h = []; const t0 = performance.now(); const f = () => { const ps = [...document.querySelectorAll('.live-time')]; if (ps.length) window.__h.push(ps.map(p => Math.round(p.getBoundingClientRect().height)).join('/') + ' ' + (ps[0].querySelector('span')?.textContent.includes('your time') ? 'mine' : ps[0].querySelector('span')?.textContent.includes('Pacific') ? 'ETPT' : '?')); if (performance.now() - t0 < 4000) requestAnimationFrame(f); }; requestAnimationFrame(f); };
const probe = p => p.evaluate(() => {
  const lines = el => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size; };
  const vw = document.documentElement.clientWidth;
  const ps = [...document.querySelectorAll('main .live-time')].map(p => {
    const [shown, ...rooms] = p.querySelectorAll(':scope > span');
    const nb = shown.querySelector('.live-night');
    let night = '';
    if (nb) { const nl = lines(nb); const nbTop = Math.round(nb.getBoundingClientRect().top); const pTop = Math.round(p.getBoundingClientRect().top);
      // width it needs unbroken, measured in place
      const m = document.createElement('span'); m.style.cssText = 'display:inline-block;white-space:nowrap;position:absolute;visibility:hidden'; m.textContent = nb.textContent.replace(/ /g, ' '); shown.appendChild(m); const need = m.getBoundingClientRect().width; m.remove();
      night = ` night ${nl}L need ${need.toFixed(1)} col ${shown.getBoundingClientRect().width.toFixed(1)}`; }
    return { cls: p.className.split(' ')[1], shown: lines(shown), rooms: Math.max(0, ...rooms.map(lines)), h: Math.round(p.getBoundingClientRect().height), night, nbl: nb ? lines(nb) : 0, need: nb ? +night.split('need ')[1].split(' ')[0] : 0, col: shown.getBoundingClientRect().width, text: shown.textContent };
  });
  return { sw: document.documentElement.scrollWidth, vw, ps };
});
const zones = [['Atlantic/Azores', 'azores'], ['Pacific/Auckland', 'auckland'], ['America/Chicago', 'chicago'], ['Pacific/Pago_Pago', 'pagopago'], ['Europe/London', 'london'], ['America/New_York', 'newyork'], ['Asia/Tokyo', 'tokyo']];
for (const [tz, name] of zones) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', timezoneId: tz });
  await ctx.addInitScript(heightsInit);
  const p = await ctx.newPage(); await wait(8000);
  await p.goto(base + '/live', { waitUntil: 'load' }); await p.waitForTimeout(4500); await edge(p);
  const hs = await p.evaluate(() => window.__h); log(`== ${name} first 4 s heights at 390: ${[...new Set(hs)].join(' → ')}`);
  const first = await probe(p); for (const x of first.ps) log(`   ${x.cls}: "${x.text}"`);
  const bad = []; let sum = {};
  for (let w = 320; w <= 430; w++) {
    await p.setViewportSize({ width: w, height: 844 }); await p.waitForTimeout(60);
    const r = await probe(p);
    if (r.sw > r.vw) bad.push(`${w}: SCROLL ${r.sw}>${r.vw}`);
    for (const x of r.ps) {
      if (x.rooms > x.shown) { const k = `${x.cls} room>shown`; (sum[k] ||= []).push(`${w}(${x.shown}/${x.rooms})`); }
      if (x.nbl > 1 && x.need <= x.col + 0.5) bad.push(`${w}: ${x.cls} night breaks though it fits${x.night}`);
      if (x.nbl > 1) { const k = `${x.cls} night breaks (allowed, wider than line)`; (sum[k] ||= []).push(`${w}${x.night}`); }
    }
  }
  log(`   sweep 320–430: ${bad.length ? 'DRIFT\n     ' + bad.join('\n     ') : 'no sideways scroll, no break where it fits'}`);
  for (const [k, v] of Object.entries(sum)) log(`   ${k}: ${v.length > 6 ? v.slice(0, 3).join(', ') + ` … ${v.at(-1)} (${v.length} widths)` : v.join(', ')}`);
  for (const [w, s] of [[320, 'dark'], [390, 'dark'], [390, 'light'], [1280, 'dark']]) {
    await p.setViewportSize({ width: w, height: w === 1280 ? 800 : 844 }); await p.emulateMedia({ colorScheme: s }); await p.waitForTimeout(300);
    await p.screenshot({ path: `${D}live-${name}-${w}-${s}.png` });
  }
  if (name === 'azores') for (const w of [320, 324, 325, 330]) { await p.setViewportSize({ width: w, height: 600 }); await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200); await p.screenshot({ path: `${D}live-azores-${w}-meetline.png`, clip: { x: 0, y: 0, width: w, height: 400 } }); }
  if (name === 'auckland' || name === 'pagopago') for (const w of [320, 430]) { await p.setViewportSize({ width: w, height: 844 }); await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200); const e = p.locator('main .board-empty'); await e.scrollIntoViewIfNeeded(); const r = await e.boundingBox(); await p.screenshot({ path: `${D}live-${name}-${w}-boardline.png`, clip: { x: 0, y: Math.max(0, r.y - 16), width: w, height: r.height + 32 } }); }
  save(); await ctx.close();
}
// /platform as the test lifter
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Chicago' }); const p = await ctx.newPage(); await wait(8000);
  await p.goto(base + '/signin/test', { waitUntil: 'load' }); await edge(p);
  log('signin buttons: ' + JSON.stringify(await p.locator('main button').allInnerTexts()));
  const btn = p.getByRole('button', { name: /sign in as the test lifter/i }).first();
  if (!(await btn.count())) { log('no lifter sign-in button'); save(); await b.close(); process.exit(0); }
  await btn.click(); await p.waitForURL(u => !u.pathname.startsWith('/signin'), { timeout: 30000 }); await ctx.storageState({ path: D + 'lifter-state.json' }); await ctx.close();
}
for (const [tz, name] of [['America/New_York', 'newyork'], ['America/Chicago', 'chicago'], ['Europe/London', 'london'], ['Pacific/Auckland', 'auckland'], ['Pacific/Pago_Pago', 'pagopago'], ['Asia/Kolkata', 'kolkata']]) {
  const ctx = await b.newContext({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, colorScheme: 'dark', timezoneId: tz, storageState: D + 'lifter-state.json' });
  const p = await ctx.newPage(); await wait(8000);
  const r = await p.goto(base + '/platform', { waitUntil: 'load' }); await p.waitForTimeout(3000); await edge(p);
  const info = async () => p.evaluate(() => { const b = document.querySelector('main .body-l'); const r = document.createRange(); if (b) r.selectNodeContents(b); const tops = b ? [...r.getClientRects()].map(x => Math.round(x.top)) : []; return { h1: document.querySelector('main h1')?.innerText, body: b?.innerText, lines: new Set(tops).size, sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }; });
  for (const [w, s] of [[320, 'dark'], [390, 'light'], [1280, 'dark']]) {
    await p.setViewportSize({ width: w, height: w === 1280 ? 800 : 700 }); await p.emulateMedia({ colorScheme: s }); await p.waitForTimeout(300);
    const i = await info(); log(`== /platform ${name} ${w} ${s} ${r.status()} ${p.url().replace(base, '')}: h1 "${i.h1}" | body "${i.body}" ${i.lines}L sw ${i.sw}/${i.vw}`);
    await p.screenshot({ path: `${D}platform-${name}-${w}-${s}.png` });
  }
  // the bracket must not break: sweep 320–430
  const brk = []; for (let w = 320; w <= 430; w += 1) { await p.setViewportSize({ width: w, height: 700 }); await p.waitForTimeout(40); const x = await p.evaluate(() => { const b = document.querySelector('main .body-l'); if (!b) return null; const t = b.textContent; const i = t.indexOf('('); if (i < 0) return 'none'; const node = [...b.childNodes].find(n => n.nodeType === 3 && n.textContent.includes('(')) || b.firstChild; const r = document.createRange(); const tn = node.nodeType === 3 ? node : node.firstChild; const j = tn.textContent.indexOf('('); r.setStart(tn, j); r.setEnd(tn, tn.textContent.length); return new Set([...r.getClientRects()].filter(q => q.width > 0).map(q => Math.round(q.top))).size + (document.documentElement.scrollWidth > document.documentElement.clientWidth ? ' SCROLL' : ''); }); if (x !== 1 && x !== 'none') brk.push(`${w}:${x}`); }
  log(`   bracket sweep 320–430: ${brk.length ? 'BREAKS ' + brk.join(' ') : 'one line everywhere'}`);
  save(); await ctx.close();
}
// /rules
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' }); const p = await ctx.newPage(); await wait(8000);
  await p.goto(base + '/rules', { waitUntil: 'load' }); await p.waitForTimeout(2000); await edge(p);
  log(`== /rules: straight quotes ${await p.evaluate(() => (document.querySelector('main').innerText.match(/['"]/g) || []).length)}, curly Press ${await p.evaluate(() => (document.querySelector('main').innerText.match(/‘Press!’/g) || []).length)}, sw ${await p.evaluate(() => document.documentElement.scrollWidth)}`);
  await ctx.close();
}
save(); await b.close();
