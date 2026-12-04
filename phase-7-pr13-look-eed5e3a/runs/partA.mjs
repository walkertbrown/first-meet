// eed5e3a: Barbell week 5 session A: the demo strip on warm-up / movements / offer at 320 and 390, the "How many did
// you do?" picker's focus, Escape, Tab and pick (look 5.8), then the stage HUD at 390 and 320, and the result.
import * as fs from 'fs';
import { open } from './lib.mjs';
const { b, p, log, save, go, after, shoot } = await open('partA');
const D = new URL('.', import.meta.url).pathname;
const CAM = fs.readFileSync(D + 'cam.js', 'utf8');
await p.addInitScript({ content: CAM.replace('__CLIP__', '/samples/good-lift-wabba.mp4') });
const strip = async nm => log(nm + ' strip: ' + await p.evaluate(() => { const s = document.querySelector('.demo-strip'); if (!s) return 'none'; const r = s.getBoundingClientRect(); const e = s.querySelector('.eyebrow'); return `${r.x},${r.y} ${r.width}x${r.height} inMain=${!!s.closest('main')} eyebrow ${e.scrollWidth}>${e.clientWidth} sw=${document.documentElement.scrollWidth}`; }));
const foc = () => p.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return `${a.tagName}.${a.className} "${(a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 50)}" pressed=${a.getAttribute('aria-pressed')} ring=${cs.boxShadow} outline=${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} | card=${!!document.querySelector('[aria-labelledby=howmany]')} role=${document.querySelector('[aria-labelledby=howmany]')?.getAttribute('role')}`; });

await go('/demo');
await p.getByLabel('Name on your card').fill('Lookie P7 eed');
await p.getByRole('button', { name: 'Try training' }).click(); await after('Try training');
await go('/me');
const later = p.getByRole('button', { name: 'Later week' });
for (let i = 0; i < 6 && !(await p.getByRole('button', { name: 'Jump to week 5' }).isVisible()); i++) { await later.click(); await p.waitForTimeout(200); }
await p.getByRole('button', { name: 'Jump to week 5' }).click(); await after('Jump');
await p.waitForTimeout(6000);
await p.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click(); await after('Start session');
await p.waitForTimeout(1500);
for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: w === 320 ? 568 : 844 }); await p.waitForTimeout(300); await strip('warmup ' + w); }
await shoot('sess-warmup', { full: false, only: ['320-light', '390-light', '390-dark'] });
const warm = p.locator('a, button').filter({ hasText: /^Done warming up$/ }).first(); if (await warm.isVisible()) await warm.click();
await p.waitForTimeout(2000);
for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: w === 320 ? 568 : 844 }); await p.waitForTimeout(300); await strip('move1 ' + w); }
await shoot('sess-move1', { full: false, only: ['320-light', '390-light'] });

// the picker
await p.locator('.set-btn[data-done="false"]:not([disabled])').first().click(); await p.waitForTimeout(2500);
const doneBtn = p.locator('.set-btn[data-done="true"]').first();
await doneBtn.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
log('picker open (Enter): ' + await foc());
await p.locator('[aria-labelledby=howmany]').screenshot({ path: `${D}picker-open-390-light.png` }).catch(() => log('no card shot'));
await p.screenshot({ path: `${D}picker-open-page-390-light.png` });
await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(300);
await p.locator('[aria-labelledby=howmany]').screenshot({ path: `${D}picker-open-390-dark.png` }).catch(() => {});
await p.emulateMedia({ colorScheme: 'light' });
await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(150); log('after ArrowLeft: ' + await foc());
await p.keyboard.press('Shift+Tab'); await p.waitForTimeout(150); log('after Shift+Tab: ' + await foc());
await p.locator('[aria-labelledby=howmany]').screenshot({ path: `${D}picker-tabbed-390-light.png` }).catch(() => {});
await p.keyboard.press('Escape'); await p.waitForTimeout(400); log('after Escape: ' + await foc());
log('set label after Escape: ' + await doneBtn.getAttribute('aria-label'));
await p.screenshot({ path: `${D}picker-escaped-390-light.png` });
await doneBtn.click(); await p.waitForTimeout(500); log('picker open (tap): ' + await foc());
const pick = p.locator('.reps-pick button', { hasText: /^3$/ });
await pick.click(); await p.waitForTimeout(3000); log('after pick 3: ' + await foc());
log('set label after pick: ' + await doneBtn.getAttribute('aria-label'));
await p.screenshot({ path: `${D}picker-picked-390-light.png` });

const offer = p.locator('.sheet-title', { hasText: /^Film your last/ });
for (let i = 0; i < 12 && !(await offer.isVisible()); i++) { await p.locator('.set-btn[data-done="false"]:not([disabled])').first().click(); await p.waitForTimeout(2500); }
for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: w === 320 ? 568 : 844 }); await p.waitForTimeout(300); await strip('offer ' + w); }
await shoot('offer', { full: false, only: ['320-light', '390-light', '390-dark', '1280-light'] });
save();
await p.getByRole('button', { name: 'Film my set' }).click();
const hud = () => p.evaluate(() => { const R = s => { const e = document.querySelector(s); if (!e) return s + ' none'; const r = e.getBoundingClientRect(); return `${s} ${r.left.toFixed(0)}-${r.right.toFixed(0)} y${r.top.toFixed(0)} h${r.height.toFixed(0)}`; }; return [R('.jset .hud .eyebrow'), R('.jset .meet-hud-weight'), R('.jset .meet-reps'), R('.jset .try-sound-toggle'), 'strip ' + (document.querySelector('.demo-strip') ? getComputedStyle(document.querySelector('.demo-strip')).zIndex : '-'), 'sw ' + document.documentElement.scrollWidth].join(' | '); });
await p.waitForTimeout(6000);
for (const w of [390, 320, 1280]) { await p.setViewportSize({ width: w, height: w === 320 ? 568 : w === 1280 ? 800 : 844 }); await p.waitForTimeout(400); log(`stage ${w}: ` + await hud()); await p.screenshot({ path: `${D}stage-${w}-light.png` }); }
await p.setViewportSize({ width: 390, height: 844 });
await p.locator('.jset-line').waitFor({ timeout: 4 * 60_000 }).catch(() => log('no result in 4 min'));
await p.waitForTimeout(600);
await shoot('result', { only: ['320-light', '390-light', '390-dark', '1280-light'] });
save(); await b.close();
