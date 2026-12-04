import { chromium } from '/home/walker/.browser-kit/node_modules/playwright/index.mjs';
const b = await chromium.launch({ channel: 'chromium' }); const p = await b.newPage();
const F = new URL('../fm/web/public/fonts/anybody-normal-latin.woff2', import.meta.url).href;
await p.setContent(`<style>@font-face{font-family:A;src:url(${F});font-weight:100 900;font-stretch:50% 150%}body{font-family:A}span{display:inline-block;white-space:nowrap;font-weight:900;font-stretch:118%;font-size:44px;line-height:44px;font-variant-numeric:tabular-nums lining-nums}</style>` + ['REP 1','REP 9','REP 10','REP 12','REP 20','6 / 8','12 / 12'].map(t=>`<div><span>${t}</span></div>`).join(''));
await p.evaluate(() => document.fonts.ready);
console.log(await p.$$eval('span', s => s.map(e => e.textContent + ' ' + e.getBoundingClientRect().width.toFixed(1)).join(' | ')));
await b.close();
