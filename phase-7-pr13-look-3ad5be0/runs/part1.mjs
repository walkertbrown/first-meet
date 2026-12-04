// Part 1: /demo "Try training" → Today, Me's "Jump to week", and the week 1 session (warm-up, a finder movement with
// its how-to, the finder question, the rest line, Next).
import { open } from './lib.mjs';
const { b, p, log, save, go, after, shoot } = await open('part1');

await go('/demo');
await shoot('demo', { only: ['390-light', '1280-light'] });
await p.getByLabel('Name on your card').fill('Lookie P7');
await p.getByRole('button', { name: 'Try training' }).click(); await after('Try training');
await shoot('today-w1');

await go('/me');
await shoot('me');
await p.getByRole('button', { name: 'Later week' }).click(); await p.getByRole('button', { name: 'Later week' }).click(); await p.waitForTimeout(300);
await p.getByRole('button', { name: 'Later week' }).focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
await shoot('me-stepped', { only: ['360-light', '390-dark'] });

await go('/today');
await p.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click(); await after('Start session');
await p.waitForTimeout(2000);
await shoot('sess-warmup');
const warm = p.locator('a, button').filter({ hasText: /^Done warming up$/ }).first();
if (await warm.isVisible()) await warm.click();
await p.waitForTimeout(800);
const det = p.locator('details.card'); if (await det.count()) await det.first().evaluate(d => { d.open = true; });
await p.waitForTimeout(400);
await shoot('sess-move1');
const free = p.locator('.set-btn[data-done="false"]:not([disabled])').first();
if (await free.count()) { await free.click(); await p.waitForTimeout(3000); }
await shoot('sess-finderq', { only: ['320-light', '390-light', '390-dark', '1280-light'] });
const maybe = p.getByRole('button', { name: 'Maybe', exact: true });
if (await maybe.count()) { await maybe.click(); await p.waitForTimeout(3000); }
await shoot('sess-finderdone', { only: ['390-light', '390-dark'] });
log('buttons now: ' + JSON.stringify(await p.locator('main button').evaluateAll(bs => bs.map(x => x.innerText.trim()).filter(Boolean))));
save(); await b.close();
