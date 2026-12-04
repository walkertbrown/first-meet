// Phase 7 end to end on staging: "Try training" from /demo, "Jump to week 5" in Me, session A's squat sets, then
// the judged set (5.17) filmed with the stand-in camera (the good sample squat). Her phone calls the rep with the
// meet's own commands and judge: the result page shows a lamp per rep, the line, and "Keep this clip". Only against a
// running site with its database (E2E_BASE_URL).
import { expect, test } from './fixtures';
import { fakeCamera } from './fake-camera';

test.skip(!process.env.E2E_BASE_URL, 'needs staging: the database');

test('training: week 5 session A, then the judged squat set on the phone (5.17)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeCamera(page);
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('E2E training');
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);

  // Me: "Jump to week 5" (demo only)
  await page.goto('/me');
  const later = page.getByRole('button', { name: 'Later week' });
  await expect(async () => {
    await later.click({ timeout: 2000 });
    await expect(page.getByRole('button', { name: /^Jump to week [2-9]/ })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  while (!(await page.getByRole('button', { name: 'Jump to week 5' }).isVisible())) await later.click();
  await page.getByRole('button', { name: 'Jump to week 5' }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/me') || u.search.length > 0);

  await page.goto('/today');
  await page.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click();
  await expect(page).toHaveURL(/\/session\/[\w-]+$/);
  await expect(async () => {
    const warm = page.getByRole('link', { name: 'Done warming up' });
    if (await warm.isVisible()) await warm.click({ timeout: 2000 });
    await expect(page.locator('.set-btn').first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });

  // session A's judged lift is the squat: tap its sets until the offer comes (before the last set)
  const offer = page.getByRole('heading', { name: 'Film your last squat set?' });
  for (let i = 0; i < 12 && !(await offer.isVisible()); i++) {
    await page.locator('.set-btn[data-done="false"]:not([disabled])').first().click();
    await expect(page.locator('.set-btn[data-done="true"]')).toHaveCount(i + 1, { timeout: 15_000 }).catch(() => {});
  }
  await expect(offer).toBeVisible();
  await page.getByRole('button', { name: 'Film my set' }).click();

  // the stage: the meet's own commands, then the result page
  await expect(page.locator('.jset .command')).toBeAttached({ timeout: 60_000 });
  const lamps = page.locator('.rep-lamps li');
  await expect(page.locator('.jset-line')).toHaveText(/^\d+ of \d+ reps? with white lights\.$/, { timeout: 4 * 60_000 });
  expect(await lamps.count()).toBeGreaterThan(0);
  // "Keep this clip": the upload link signs the clip's size (NerdCider item 2), and R2 takes it
  await page.getByRole('button', { name: 'Keep this clip' }).click();
  await expect(page.getByText('Clip kept.')).toBeVisible({ timeout: 60_000 });

  // "Done": back in the session, the set saved with the reps she did
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.jset')).toHaveCount(0);
  await expect(page.locator('.set-btn[data-done="true"]').last()).toHaveAttribute('aria-label', /done/);

  // Q7: a done set changes its reps by keyboard too: Enter opens "How many did you do?"
  const first = page.locator('.set-btn[data-done="true"]').first();
  await expect(first).toHaveAttribute('aria-label', /^Set 1: \d+ reps, done\. Change the reps\.$/);
  await first.focus();
  await page.keyboard.press('Enter');
  // look 5.8: a group, not a dialog; focus on the current count; Escape closes with no change, focus back on the set
  const pick = page.getByRole('group', { name: 'How many did you do?' });
  await expect(pick).toBeVisible();
  await expect(pick.locator('button[aria-pressed="true"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(pick).toHaveCount(0);
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await pick.getByRole('button', { name: '4', exact: true }).click();
  await expect(first).toHaveAttribute('aria-label', 'Set 1: 4 reps, done. Change the reps.', { timeout: 15_000 });
  await expect(first).toBeFocused();
});

test('training: "Done warming up" tapped before the page\'s script loads still moves on (NerdCider item 4)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('E2E warm-up');
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click();
  await expect(page).toHaveURL(/\/session\/[\w-]+$/);
  const url = page.url();
  // a fresh load with the page's scripts held back: only the server's HTML is there
  let release!: () => void;
  const held = new Promise<void>(r => { release = r; });
  // a held request the click's navigation cancels is already handled when it's let go (CI, 93b3652)
  await page.route('**/_next/static/chunks/**', async route => { await held; await route.continue().catch(() => undefined); });
  await page.goto(url, { waitUntil: 'commit' });
  await page.getByRole('link', { name: 'Done warming up' }).click();
  await expect(page).toHaveURL(/\?warm=done$/);
  await expect(page.locator('.set-btn').first()).toBeVisible();
  release();
  await page.unroute('**/_next/static/chunks/**');
});

// From /demo to a home lifter's judged set's stage, as the first test goes (week 5, session A).
// The rep counter is a home lift's (look 5.14b), so this picks Home.
async function toJudgedSet(page: import('./fixtures').Page, name: string) {
  await fakeCamera(page);
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill(name);
  await page.getByRole('radio', { name: 'Home' }).check();
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto('/me');
  const later = page.getByRole('button', { name: 'Later week' });
  await expect(async () => {
    await later.click({ timeout: 2000 });
    await expect(page.getByRole('button', { name: /^Jump to week [2-9]/ })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  while (!(await page.getByRole('button', { name: 'Jump to week 5' }).isVisible())) await later.click();
  await page.getByRole('button', { name: 'Jump to week 5' }).click();
  await page.waitForURL(u => !u.pathname.startsWith('/me') || u.search.length > 0);
  await page.goto('/today');
  await page.getByRole('button', { name: /^(Start session|Back to my session)$/ }).click();
  await expect(page).toHaveURL(/\/session\/[\w-]+$/);
  await expect(async () => {
    const warm = page.getByRole('link', { name: 'Done warming up' });
    if (await warm.isVisible()) await warm.click({ timeout: 2000 });
    await expect(page.locator('.set-btn').first()).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  const offer = page.getByRole('heading', { name: /^Film your last .+ set\?$/ });
  for (let i = 0; i < 12 && !(await offer.isVisible()); i++) {
    await page.locator('.set-btn[data-done="false"]:not([disabled])').first().click();
    await expect(page.locator('.set-btn[data-done="true"]')).toHaveCount(i + 1, { timeout: 15_000 }).catch(() => {});
  }
  await expect(offer).toBeVisible();
  await page.getByRole('button', { name: 'Film my set' }).click();
}

// CT-ITEM-124 (look 5.14b, LookieBot Dec 4): on a phone on its side, training's counter takes the meet's place, centred
// 16 px under the command's line box, at "REP 20" and "20 / 20". It overlaps nothing on the stage and the top row
// doesn't move. Portrait keeps the hung counter. No tick with motion off.
const LAND: [number, number][] = [[844, 390], [932, 430], [740, 360], [640, 360]];
const TALL: [number, number][] = [[320, 568], [360, 640], [390, 844]];
test('training on its side: the counter sits centred under the command, over nothing; portrait keeps it hung (look 5.14b)', async ({ page }, info) => {
  test.setTimeout(6 * 60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toJudgedSet(page, 'E2E training counter');
  const real = page.locator('.jset .stage > .meet-reps');
  await expect(real).toBeAttached({ timeout: 3 * 60_000 });
  // hold the stage still, with copies of both counters (the stage's and the HUD's) at the widest count
  await page.evaluate(() => {
    document.querySelectorAll('video').forEach(v => v.pause());
    for (const [sel, tag] of [['.jset .stage > .meet-reps', 'stage-copy'], ['.jset .meet-hud-right .meet-reps', 'hud-copy']]) {
      const el = document.querySelector(sel) as HTMLElement;
      const copy = el.cloneNode(true) as HTMLElement;
      copy.dataset.test = tag; copy.removeAttribute('aria-live');
      el.style.visibility = 'hidden';
      el.after(copy);
    }
  });
  for (const text of ['20 / 20', 'REP 20']) {
    await page.evaluate(t => document.querySelectorAll<HTMLElement>('[data-test$="-copy"]').forEach(c => { c.textContent = t; }), text);
    for (const [w, h] of LAND) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const stage = document.querySelector('.jset .stage') as HTMLElement;
        const copy = stage.querySelector('[data-test="stage-copy"]') as HTMLElement;
        const hud = stage.querySelector('[data-test="hud-copy"]') as HTMLElement;
        const textBox = (el: Element) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg; };
        const t = textBox(copy).getBoundingClientRect();
        const s = stage.getBoundingClientRect();
        const cmd = stage.querySelector('.command') as HTMLElement;
        const probe = document.createElement('span'); probe.className = 'c hold'; probe.textContent = 'SQUAT!';
        const had = Array.from(cmd.children) as HTMLElement[]; had.forEach(c => { c.style.display = 'none'; });
        cmd.append(probe);
        const line = probe.getBoundingClientRect(), cmdText = textBox(probe).getBoundingClientRect();
        // a stand-in for Done, which shows while an open set lifts. The spot line and the slow-model line never show
        // with the counter: the slow line clears once the judge loads, before the spot; the spot line is the spot
        // phase's, and the counter shows only while lifting or recording.
        const extras = [['btn ghost jset-stop', 'button', 'Done']]
          .map(([cls, tag, words]) => { const e = document.createElement(tag); e.className = cls; e.textContent = words; stage.append(e); return e; });
        const hits: string[] = [];
        for (const o of Array.from(stage.querySelectorAll('*')) as HTMLElement[]) {
          if (o === copy || copy.contains(o) || o.classList.contains('meet-reps') || o.closest('.command') && o !== probe) continue;
          if (!o.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
          const control = o.matches('button, a, .rec');
          if (!control && !(o.children.length === 0 && (o.textContent || '').trim())) continue;
          const d = control ? o.getBoundingClientRect() : textBox(o).getBoundingClientRect();
          if (!d.width || !d.height) continue;
          if (d.left < t.right && d.right > t.left && d.top < t.bottom && d.bottom > t.top) hits.push(`${o.className}: ${(o.textContent || '').trim().slice(0, 24)}`);
        }
        probe.remove(); had.forEach(c => { c.style.display = ''; });
        const row = () => ['.meet-hud-text', '.meet-hud .close:not(.try-sound-toggle)', '.meet-hud .try-sound-toggle', '.meet-hud-right']
          .map(q => { const b = (stage.querySelector(q) as HTMLElement).getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(','); });
        const withCounter = row();
        copy.style.display = 'none';
        const without = row();
        copy.style.display = '';
        const out = {
          shown: getComputedStyle(copy).display, hudShown: getComputedStyle(hud).display,
          fontSize: getComputedStyle(copy).fontSize, lines: textBox(copy).getClientRects().length,
          centred: Math.abs((t.left + t.right) / 2 - (s.left + stage.clientWidth / 2)),
          inStage: t.left >= s.left && t.right <= s.right && t.bottom <= s.bottom,
          underLine: Math.round(copy.getBoundingClientRect().top - line.bottom), underText: Math.round(t.top - cmdText.bottom),
          aboveDone: Math.round(extras[0].getBoundingClientRect().top - copy.getBoundingClientRect().bottom),
          hits, withCounter, without,
        };
        extras.forEach(e => e.remove());
        return out;
      });
      await page.screenshot({ path: info.outputPath(`training-counter-${text.replace(/\W+/g, '')}-${w}x${h}.png`) });
      console.log('training counter', text, `${w}x${h}`, JSON.stringify(r));
      const at = `"${text}" at ${w}x${h}`;
      expect(r.shown, at).toBe('block');
      expect(r.hudShown, at).toBe('none');
      expect(r.fontSize, at).toBe('44px');
      expect(r.lines, at).toBe(1);
      expect(r.centred, at).toBeLessThanOrEqual(1);
      expect(r.inStage, at).toBe(true);
      expect(r.underLine, at).toBeGreaterThanOrEqual(15);
      expect(r.underLine, at).toBeLessThanOrEqual(17);
      expect(r.underText, at).toBeGreaterThan(0);
      expect(r.aboveDone, at).toBeGreaterThan(0);
      expect(r.hits, at).toEqual([]);
      expect(r.withCounter, at).toEqual(r.without);
    }
    // portrait: the hung counter, the stage's copy hidden
    for (const [w, h] of TALL) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const stage = document.querySelector('.jset .stage') as HTMLElement;
        const hud = stage.querySelector('[data-test="hud-copy"]') as HTMLElement;
        const col = stage.querySelector('.meet-hud-right') as HTMLElement;
        const b = hud.getBoundingClientRect(), c = col.getBoundingClientRect();
        return { shown: getComputedStyle(stage.querySelector('[data-test="stage-copy"]') as HTMLElement).display, hudShown: getComputedStyle(hud).display,
          hang: Math.round(b.top - c.bottom), right: Math.round(c.right - b.right), fontSize: getComputedStyle(hud).fontSize };
      });
      const at = `"${text}" at ${w}x${h}`;
      expect(r, at).toEqual({ shown: 'none', hudShown: 'block', hang: 12, right: 0, fontSize: '44px' });
    }
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.locator('[data-test="stage-copy"]').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await page.locator('[data-test="stage-copy"]').evaluate(e => getComputedStyle(e).animationName)).toBe('rep-tick');
});
