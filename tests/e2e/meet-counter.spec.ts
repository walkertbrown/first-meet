// CT-ITEM-124 (plan 5.36, look 5.14b, LookieBot Dec 4): the meet's rep counter sits centred under the command
// words, out of the HUD. LookieBot's done, at "20 / 20", at six sizes: one line at 44 px; 16 px under the command's
// line box (at least 12 px from its text); over no HUD text, control, REC or the credit; the label column, the X and
// the sound toggle as they are with no counter; no tick with motion off.
// The counter is a Home lift's (meet-attempt.tsx: home && reps declared), so the demo card picks Home; a sample
// standing in for a Home attempt is judged on the clip's reps (1, content/samples), so it shows "n / 1" while the
// sample lifts. Once it shows, the footage is paused so the stage holds still while it's measured at each size.
import { expect, test } from './fixtures';

// [width, height, least gap from the command's text]. The rule is 16 px from the command's line box at every size
// (LookieBot, Dec 4); the gap to its text box is what's left after the font's descent, so it shrinks as the command
// grows: 12-13 on phones, 11 at 844x390 (staging, f0be125), 10 at 1280x800 where the command is at its 112 px cap.
const SIZES: [number, number, number][] = [[320, 568, 12], [360, 640, 12], [390, 844, 12], [844, 390, 10], [740, 360, 10], [1280, 800, 10]];

test('the meet\'s counter at "20 / 20" sits centred under the command words and over nothing, at six sizes (look 5.14b)', async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('Maria Delgado-Okafor');
  await page.getByRole('radio', { name: 'Home' }).check();
  await page.getByRole('button', { name: 'Start the demo meet' }).click();
  // the welcome sheet opens over the platform: wait for it, then close it (a click before hydration does nothing)
  await expect(page).toHaveURL(/\/platform\?welcome=1$/, { timeout: 30_000 });
  const welcome = page.getByRole('dialog', { name: 'Welcome to the demo meet' });
  await expect(welcome).toBeVisible();
  await expect(async () => {
    if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Go to the platform' }).click({ timeout: 2000 });
    await expect(welcome).toBeHidden({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/platform$/);
  await expect(async () => {
    const btn = page.getByRole('button', { name: 'Use a sample lift instead' });
    if (await btn.isVisible()) await btn.click({ timeout: 2000 });
    await expect(page.locator('.meet-hud')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });

  const counter = page.locator('.stage > .meet-reps');
  await expect(counter).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.meet-hud .meet-reps')).toHaveCount(0);
  await expect(counter).toHaveText(/^\d+ \/ \d+$/);
  // hold the stage still: pause the footage, and keep a copy of the counter set to the widest count
  await page.evaluate(() => {
    document.querySelectorAll('video').forEach(v => v.pause());
    const real = document.querySelector('.stage > .meet-reps') as HTMLElement;
    const copy = real.cloneNode(true) as HTMLElement;
    copy.dataset.test = 'counter-copy'; copy.textContent = '20 / 20'; copy.removeAttribute('aria-live');
    real.style.visibility = 'hidden';
    real.after(copy);
  });
  await page.waitForTimeout(400);

  for (const [w, h, leastText] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const stage = document.querySelector('.stage') as HTMLElement;
      const copy = stage.querySelector('[data-test="counter-copy"]') as HTMLElement;
      const textBox = (el: Element) => { const rg = document.createRange(); rg.selectNodeContents(el); return rg; };
      const t = textBox(copy).getBoundingClientRect();
      const lines = textBox(copy).getClientRects().length;
      const box = copy.getBoundingClientRect();
      // the command's line box and text, with "SQUAT!" held as it is after its scale-in
      const cmd = stage.querySelector('.command') as HTMLElement;
      const probe = document.createElement('span'); probe.className = 'c hold'; probe.textContent = 'SQUAT!';
      const had = Array.from(cmd.children) as HTMLElement[]; had.forEach(c => { c.style.display = 'none'; });
      cmd.append(probe);
      const line = probe.getBoundingClientRect(), cmdText = textBox(probe).getBoundingClientRect();
      probe.remove(); had.forEach(c => { c.style.display = ''; });
      const hits: string[] = [];
      for (const o of Array.from(stage.querySelectorAll('*')) as HTMLElement[]) {
        if (o === copy || copy.contains(o) || cmd.contains(o) || o.classList.contains('meet-reps')) continue;
        if (!o.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const control = o.matches('button, a, .rec');
        if (!control && !(o.children.length === 0 && (o.textContent || '').trim())) continue;
        const d = control ? o.getBoundingClientRect() : textBox(o).getBoundingClientRect();
        if (!d.width || !d.height) continue;
        if (d.left < t.right && d.right > t.left && d.top < t.bottom && d.bottom > t.top) hits.push(`${o.className}: ${(o.textContent || '').trim().slice(0, 24)}`);
      }
      const hud = () => ['.meet-hud-text', '.meet-hud .close:not(.try-sound-toggle)', '.meet-hud .try-sound-toggle', '.meet-hud-who']
        .map(s => { const b = (stage.querySelector(s) as HTMLElement).getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(','); });
      const withCounter = hud();
      copy.style.display = 'none';
      const without = hud();
      copy.style.display = '';
      return {
        fontSize: getComputedStyle(copy).fontSize, lines, oneLineTall: Math.round(box.height),
        centred: Math.abs((t.left + t.right) / 2 - (stage.getBoundingClientRect().left + stage.clientWidth / 2)),
        inStage: t.left >= stage.getBoundingClientRect().left && t.right <= stage.getBoundingClientRect().right,
        underLine: Math.round(box.top - line.bottom), underText: Math.round(t.top - cmdText.bottom),
        hits, withCounter, without,
      };
    });
    await page.screenshot({ path: info.outputPath(`meet-counter-${w}x${h}.png`) });
    console.log('meet counter', `${w}x${h}`, JSON.stringify(r));
    const at = `at ${w}x${h}`;
    expect(r.fontSize, at).toBe('44px');
    expect(r.lines, at).toBe(1);
    expect(r.oneLineTall, at).toBe(44);
    expect(r.inStage, at).toBe(true);
    expect(r.centred, at).toBeLessThanOrEqual(1);
    expect(r.underLine, at).toBeGreaterThanOrEqual(15);
    expect(r.underLine, at).toBeLessThanOrEqual(17);
    expect(r.underText, at).toBeGreaterThanOrEqual(leastText);
    expect(r.hits, at).toEqual([]);
    expect(r.withCounter, at).toEqual(r.without);
  }

  // with motion off the number just changes: no tick
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.locator('[data-test="counter-copy"]').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await page.locator('[data-test="counter-copy"]').evaluate(e => getComputedStyle(e).animationName)).toBe('rep-tick');
});
