// Phase 6 "Done when": /rules and /privacy show 5.37's and 5.38's words, every footer link to them answers 200 at
// 360, 390 and 1280, and the waiver on /rules matches 5.11's (on /join/rules) word for word. Neither page needs the
// database, so this runs on the built site too.
import { expect, test } from '@playwright/test';
import { RULES_WORDS } from '../../web/lib/join-words';
import { PRIVACY_PAGE, RULES_PAGE } from '../../web/lib/reading-words';

const FOOTERS = ['/', '/sample', '/status', '/rules', '/privacy'];

for (const width of [360, 390, 1280]) {
  test(`every footer’s Rules and Privacy answer 200, with no sideways scroll, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 1000 ? 900 : 800 });
    for (const from of FOOTERS) {
      await page.goto(from);
      for (const [name, path, title] of [['Rules', '/rules', RULES_PAGE.title], ['Privacy', '/privacy', PRIVACY_PAGE.title]] as const) {
        const link = page.locator('footer.footer').getByRole('link', { name, exact: true });
        await expect(link).toHaveAttribute('href', path);
        expect((await page.request.get(path)).status()).toBe(200);
        await link.click();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
        await page.goto(from);
      }
    }
  });
}

test('/rules: 5.11\'s sections and waiver word for word, the reasons, and "Join the next meet"', async ({ page }) => {
  await page.goto('/rules');
  for (const [head, body] of RULES_WORDS.sections) {
    await expect(page.getByRole('heading', { level: 2, name: head, exact: true })).toBeVisible();
    await expect(page.getByText(body, { exact: true })).toBeVisible();
  }
  await expect(page.locator('.waiver blockquote')).toHaveText(RULES_WORDS.waiver);
  await expect(page.locator('.waiver input[type=checkbox]')).toHaveCount(0);
  for (const r of ['DEPTH', 'LOCKOUT', 'PAUSE', 'FEET', 'HITCH', 'WEIGHT', 'FRAME']) await expect(page.getByRole('heading', { level: 3, name: r, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Join the next meet' })).toHaveAttribute('href', '/join');
});

test('/privacy: 5.38\'s words', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByText(PRIVACY_PAGE.lead, { exact: true })).toBeVisible();
  for (const k of PRIVACY_PAGE.keep) await expect(page.getByText(k, { exact: true })).toBeVisible();
  for (const [head, body] of PRIVACY_PAGE.sections) {
    await expect(page.getByRole('heading', { level: 2, name: head, exact: true })).toBeVisible();
    await expect(page.getByText(body, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(PRIVACY_PAGE.questions, { exact: true })).toBeVisible();
});
