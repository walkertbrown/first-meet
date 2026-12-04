// Phase 7 (PR #13 at 3ad5be0, re-check) look check on staging: shared parts. One context per run; /models/, /fonts/ and
// /samples/ answered from the repo so Render's bandwidth isn't spent; about 8 s between page loads.
import * as fs from 'fs';
import { join } from 'path';
import { chromium } from '/home/walker/.browser-kit/node_modules/playwright/index.mjs';
export const D = new URL('.', import.meta.url).pathname;
const REPO = D + '../fm/';
export const base = 'https://first-meet-web-staging.onrender.com';

export async function open(name) {
  const out = []; const log = s => { out.push(s); console.log(s); };
  const save = () => fs.writeFileSync(D + name + '.txt', out.join('\n'));
  const b = await chromium.launch({ channel: 'chromium' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' });
  await ctx.route(u => u.origin === base && /^\/(models|fonts|samples)\/[\w.-]+$/.test(u.pathname), async route => {
    const p = new URL(route.request().url()).pathname;
    const file = p.startsWith('/samples/') ? join(REPO, 'content', p) : join(REPO, 'web/public', p);
    let body; try { body = fs.readFileSync(file); } catch { return route.continue(); }
    const type = p.endsWith('.woff2') ? 'font/woff2' : p.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream';
    await route.fulfill({ status: 200, body, headers: { 'content-type': type, 'access-control-allow-origin': '*' } });
  });
  const p = await ctx.newPage();
  const edge = async () => { if (await p.getByText('Performing security verification').count()) { log('EDGE ' + p.url()); save(); await b.close(); process.exit(1); } };
  const go = async u => { await p.waitForTimeout(8000); const r = await p.goto(base + u, { waitUntil: 'load' }); await p.waitForTimeout(1500); await edge(); log(`== ${u} ${r.status()} ${p.url()}`); };
  const after = async what => { await p.waitForLoadState('load'); await p.waitForTimeout(2500); await edge(); log(`== after ${what}: ${p.url()}`); };
  const sizes = [[320, 568, 'light'], [360, 640, 'light'], [390, 844, 'light'], [390, 844, 'dark'], [1280, 800, 'light'], [1280, 800, 'dark']];
  const shoot = async (nm, { full = true, only } = {}) => {
    for (const [w, h, s] of sizes) {
      if (only && !only.includes(`${w}-${s}`)) continue;
      await p.setViewportSize({ width: w, height: h }); await p.emulateMedia({ colorScheme: s }); await p.waitForTimeout(400);
      log(`-- ${nm} ${w} ${s}\n   ` + await probe(p)); await p.screenshot({ path: `${D}${nm}-${w}-${s}.png`, fullPage: full });
    }
    await p.setViewportSize({ width: 390, height: 844 }); await p.emulateMedia({ colorScheme: 'light' }); save();
  };
  return { b, ctx, p, log, save, edge, go, after, shoot };
}

export const probe = p => p.evaluate(() => {
  const cs = e => getComputedStyle(e);
  const R = e => { const r = e.getBoundingClientRect(); return `${r.x.toFixed(1)},${r.y.toFixed(1)} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`; };
  const F = e => { const c = cs(e); return `${c.fontFamily.split(',')[0].replace(/"/g, '')} ${c.fontWeight} ${c.fontStretch} ${c.fontSize}/${c.lineHeight} ls ${c.letterSpacing} ${c.color}`; };
  const T = e => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 60);
  const vw = document.documentElement.clientWidth; const L = [];
  L.push(`sw ${document.documentElement.scrollWidth}/${vw} body ${cs(document.body).backgroundColor} chalk ${cs(document.documentElement).getPropertyValue('--chalk')}`);
  const root = document.querySelector('.jset') || document.querySelector('main') || document.body;
  L.push(`root ${root.tagName}.${root.className} ${R(root)}`);
  const all = [...root.querySelectorAll('*')].filter(e => e.getClientRects().length);
  const wide = all.filter(e => e.getBoundingClientRect().right > vw + 0.5).slice(0, 6).map(e => `${e.tagName}.${e.className?.baseVal ?? e.className} r=${e.getBoundingClientRect().right.toFixed(1)}`);
  const spill = all.filter(e => !(e instanceof SVGElement) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !['auto', 'scroll'].includes(cs(e).overflowX)).slice(0, 6).map(e => `${e.tagName}.${e.className} ${e.scrollWidth}>${e.clientWidth} "${T(e)}"`);
  if (wide.length) L.push('WIDE ' + wide.join(' | ')); if (spill.length) L.push('SPILL ' + spill.join(' | '));
  const strip = document.querySelector('.demo-strip, [class*="demo-strip"], [class*="demostrip"]'); L.push(`demo strip: ${strip ? R(strip) + ' "' + T(strip) + '"' : 'none'}`);
  const tabs = document.querySelector('.tabs'); if (tabs) L.push(`tabs ${R(tabs)} bg ${cs(tabs).backgroundColor} | ${[...tabs.querySelectorAll('.tab')].map(t => `${T(t)}${t.getAttribute('aria-current') ? '*' : ''} ${R(t)}`).join(' ; ')}`);
  const seen = new Set();
  for (const sel of ['.eyebrow', '.page-title', '.sheet-title', '.body-l', '.body', '.small', '.strong', '.weight-xl', '.weight-m', '.meet-total', '.step-n', '.link', '.caption']) {
    const es = [...root.querySelectorAll(sel)].filter(e => e.getClientRects().length).slice(0, sel === '.eyebrow' || sel === '.small' ? 4 : 2);
    for (const e of es) { if (seen.has(e)) continue; seen.add(e); L.push(`${sel} "${T(e)}" ${R(e)} ${F(e)}${sel === '.link' ? ` ul ${cs(e).textDecorationThickness} off ${cs(e).textUnderlineOffset}` : ''}${/num|tabular/.test(cs(e).fontVariantNumeric) ? ' tnum' : ''}`); }
  }
  for (const e of [...root.querySelectorAll('.btn')].filter(e => e.getClientRects().length).slice(0, 4)) { const c = cs(e); L.push(`btn "${T(e)}" ${R(e)} bg ${c.backgroundColor} fg ${c.color} ring ${c.boxShadow} r ${c.borderRadius} ${c.fontWeight} ${c.fontSize} op ${c.opacity} dis ${e.disabled}`); }
  for (const e of [...root.querySelectorAll('.card')].filter(e => e.getClientRects().length).slice(0, 4)) { const c = cs(e); L.push(`card "${T(e).slice(0, 30)}" ${R(e)} bg ${c.backgroundColor} ring ${c.boxShadow} border ${c.borderTopWidth} r ${c.borderRadius} pad ${c.padding}`); }
  const rows = [...root.querySelectorAll('.move-row')];
  for (const e of rows) { const ic = e.querySelector('.icon-slot'); const nm = e.querySelector('.strong'); const svg = ic?.querySelector('svg'); L.push(`row "${T(nm)}" ${R(e)} icon ${svg ? R(svg) : 'none'} nameX ${(nm.getBoundingClientRect().x - e.getBoundingClientRect().x).toFixed(1)} nameTop ${(nm.getBoundingClientRect().y - e.getBoundingClientRect().y).toFixed(1)} ${F(nm)} meta "${T(e.querySelector('.set-line'))}" ${F(e.querySelector('.set-line'))}`); }
  for (const e of [...root.querySelectorAll('.set-btn')].slice(0, 3)) { const c = cs(e); L.push(`set-btn "${T(e)}" ${R(e)} ring ${c.boxShadow} ${c.fontSize} ${c.color} done ${e.dataset.done} dis ${e.disabled} box ${R(e.querySelector('.set-box'))} ${cs(e.querySelector('.set-box')).backgroundColor}`); }
  for (const e of [...root.querySelectorAll('.choice-btn')].slice(0, 3)) { const c = cs(e); L.push(`choice "${T(e)}" ${R(e)} ring ${c.boxShadow} pressed ${e.getAttribute('aria-pressed')}`); }
  for (const e of [...root.querySelectorAll('.step-btn')]) { const c = cs(e); L.push(`step "${e.getAttribute('aria-label')}" ${R(e)} ring ${c.boxShadow} bg ${c.backgroundColor} fg ${c.color} dis ${e.disabled} svg ${R(e.querySelector('svg'))}`); }
  const ho = [...root.querySelectorAll('.howto')].filter(e => e.getClientRects().length);
  for (const h of ho.slice(0, 3)) {
    const svgs = [...h.querySelectorAll('svg.howto-svg')];
    L.push(`howto ${R(h)} frames ${svgs.map(R).join(' ; ')} eyebrows ${[...h.querySelectorAll('.eyebrow')].map(e => `"${T(e)}" ${R(e)}`).join(' ; ')}`);
    const s = svgs[1] || svgs[0]; if (s) {
      const fig = s.querySelector('.howto-fig line, .howto-fig'); const cue = s.querySelector('.howto-cue'); const fl = s.querySelector('.howto-floor');
      L.push(`  svg bg ${cs(s).backgroundColor} fig ${fig ? `${cs(fig).stroke} ${cs(fig).strokeWidth} cap ${cs(fig).strokeLinecap} join ${cs(fig).strokeLinejoin} ve ${cs(fig).vectorEffect}` : '-'} floor ${fl ? `${cs(fl).stroke} ${cs(fl).strokeWidth} y ${fl.getAttribute('y1')}` : '-'} cue ${cue ? `${cs(cue).stroke} ${cs(cue).strokeWidth} dash ${cs(cue).strokeDasharray}` : 'none'} cues/frame ${svgs.map(x => x.querySelectorAll('.howto-cue').length).join(',')} head r ${s.querySelector('.howto-head')?.getAttribute('r')}`);
    }
  }
  for (const e of [...root.querySelectorAll('.rep-mark')].slice(0, 6)) { const a = cs(e, '::after'); L.push(`mark ${e.className} ${R(e)} ring ${cs(e).boxShadow} after ${getComputedStyle(e, '::after').height} ${getComputedStyle(e, '::after').backgroundColor}`); }
  const lamps = [...root.querySelectorAll('.rep-lamps .mini-lamp')]; if (lamps.length) L.push(`lamps ${lamps.length}: ${lamps.slice(0, 6).map(e => `${e.className} ${R(e)} ${cs(e).backgroundColor}`).join(' ; ')}`);
  const why = root.querySelector('.jset-why'); if (why) L.push(`why ${R(why)} ring ${cs(why).boxShadow} eyebrow ${F(why.querySelector('b'))}`);
  const chart = root.querySelector('.chart'); if (chart) { const ln = chart.querySelector('.ln'); const dt = chart.querySelector('.dt'); L.push(`chart ${R(chart)} ln ${ln ? cs(ln).stroke + ' ' + cs(ln).strokeWidth : '-'} dots ${chart.querySelectorAll('.dt').length} white ${chart.querySelectorAll('.dt.white').length} text ${chart.querySelector('text') ? F(chart.querySelector('text')) : '-'}`); }
  for (const e of [...document.querySelectorAll('.mini-marks')]) L.push(`mini-marks ${R(e)} label "${e.getAttribute('aria-label')}" | ${[...e.children].map(m => `${m.className} ${R(m)} bg ${cs(m).backgroundImage !== 'none' ? cs(m).backgroundImage : cs(m).backgroundColor} ring ${cs(m).boxShadow} r ${cs(m).borderRadius}`).join(' ; ')}`);
  for (const e of [...document.querySelectorAll('.lifted .mini-lamps')]) L.push(`mini-lamps ${R(e)} "${e.getAttribute('aria-label')}"`);
  for (const e of [...document.querySelectorAll('.try-stagecol')]) L.push(`stagecol hidden=${e.hidden} display ${cs(e).display} ${R(e)}`);
  for (const e of [...document.querySelectorAll('.jset-stop')]) { const c = cs(e); L.push(`jset-stop "${T(e)}" ${R(e)} bg ${c.backgroundColor} fg ${c.color} ring ${c.boxShadow} ${c.fontSize}`); }
  for (const e of [...document.querySelectorAll('.stage .rec, .rec')].filter(e => e.getClientRects().length)) L.push(`rec "${T(e)}" ${R(e)}`);
  for (const e of [...document.querySelectorAll('.meet-hud-weight, .meet-reps, .meet-hud-right')].filter(e => e.getClientRects().length)) L.push(`hud ${e.className} "${T(e)}" ${R(e)} ${F(e)}`);
  for (const e of [...document.querySelectorAll('.jump-btn')]) { const c = cs(e); L.push(`jump "${T(e)}" ${R(e)} bg ${c.backgroundColor} ring ${c.boxShadow} ${F(e)} minh ${c.minHeight}`); }
  for (const e of [...document.querySelectorAll('.howto-warmup figcaption p')]) L.push(`warm-line "${T(e)}" ${e.className} tt ${cs(e).textTransform} ${F(e)}`);
  for (const e of [...document.querySelectorAll('.lift-card h2')].slice(0, 2)) L.push(`lift-h2 "${T(e)}" ${F(e)}`);
  for (const e of [...document.querySelectorAll('.sess')]) L.push(`sess focus=${document.activeElement === e} outline ${cs(e).outlineStyle} ${cs(e).outlineWidth}`);
  const spin = [...document.querySelectorAll('[class*="spin"], [class*="loader"], [role="progressbar"]')].filter(e => e.getClientRects().length); if (spin.length) L.push('SPINNER? ' + spin.map(e => e.className).join(' '));
  const emoji = (document.body.innerText.match(/\p{Extended_Pictographic}/gu) || []).filter(c => c !== '✓'); if (emoji.length) L.push('EMOJI ' + emoji.join(''));
  const bang = [...document.body.innerText.matchAll(/[^.\n]{0,40}!/g)].map(m => m[0].trim()).slice(0, 4); if (bang.length) L.push('BANG ' + bang.join(' | '));
  return L.join('\n   ');
});
