import { chromium } from '/home/walker/.browser-kit/node_modules/playwright/index.mjs';
const b = await chromium.launch({ channel: 'chromium' }); const p = await b.newPage();
const A = new URL('../fm/web/public/fonts/atkinson-hyperlegible-next-normal-latin.woff2', import.meta.url).href;
await p.setContent(`<style>@font-face{font-family:K;src:url(${A});font-weight:200 800}span{display:inline-block;white-space:nowrap;font-family:K;font-size:15px;line-height:20px;font-weight:600}</style><span>Leave the demo</span> <span>Leave</span>`);
await p.evaluate(() => document.fonts.ready);
console.log(await p.$$eval('span', s => s.map(e => e.textContent + ' ' + e.getBoundingClientRect().width.toFixed(1)).join(' | ')));
await b.close();
