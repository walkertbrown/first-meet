// Look 4 (phone): on a short form the primary action sits at the bottom of the screen, in the thumb zone (LookieBot's
// phase 6 check at 5e3f9be: /signin, an expired link and /join/pay had it right under the form). The sent state's
// button is 24 px from the bottom; these match it. /join/pay is checked in join.spec.ts, where a join session exists.
// On desktop the 560 px column keeps the button 16 px under the form.
import { expect, test } from '@playwright/test';
import { SIGNIN_WORDS } from '../../web/lib/join-words';
import { bottomGap } from './layout';


for (const [path, name] of [['/signin', SIGNIN_WORDS.send], ['/signin?expired=1', SIGNIN_WORDS.newOne], ['/signin?e=email', SIGNIN_WORDS.send]] as const) {
  test(`${path}: "${name}" sits at the bottom at 390 x 844, and under the form on desktop`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const gap = await bottomGap(page, name);
    expect(gap, `${name} is ${gap} px from the bottom`).toBeLessThanOrEqual(48);
    expect(gap).toBeGreaterThanOrEqual(0);
    await page.setViewportSize({ width: 1280, height: 900 });
    expect(await bottomGap(page, name)).toBeGreaterThan(300);
  });
}

// /signin/test is staging's only: its long labels wrap, so it never scrolls sideways (LookieBot, PR #10 and PR #12)
for (const width of [360, 390]) {
  test(`/signin/test never scrolls sideways at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const res = await page.goto('/signin/test');
    test.skip(res?.status() === 404, 'the test sign-in is on only on staging');
    await expect(page.getByRole('heading', { name: 'Test sign-in' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    const h = (await page.getByRole('button', { name: 'Sign in as the test referee' }).boundingBox())!.height;
    expect(h).toBeGreaterThanOrEqual(56);
  });
}

// 5.9 (the Playner, Dec 2): /signin's email error clears as soon as the email changes
test('/signin?e=email: the error goes as soon as she types', async ({ page }) => {
  await page.goto('/signin?e=email');
  const email = page.getByLabel(SIGNIN_WORDS.email);
  await expect(page.getByText(SIGNIN_WORDS.badEmail)).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(async () => {
    await email.fill('');
    await email.pressSequentially('a', { delay: 20 });
    await expect(page.getByText(SIGNIN_WORDS.badEmail)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
});
