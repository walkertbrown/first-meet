// Piece 20 on screen: /ops "Show each email" lists all eight in their words for the test admin; a bad or
// made-up unsubscribe link changes nothing (a 4xx from the one-click POST, "not found" for the page).
// The good link's path (signed, a year, turns off only the session reminders) is in tests/db/reminders.
import { expect, test } from './fixtures';

test('/ops: "Show each email" shows all eight, in order, for the test admin', async ({ page }, info) => {
  await page.goto('/signin/test');
  await page.getByRole('button', { name: 'Sign in as the test admin' }).click();
  await expect(page).toHaveURL(/\/ops/);
  await page.getByRole('link', { name: 'Show each email' }).click();
  const list = page.locator('[data-test="ops-emails"] li');
  await expect(list).toHaveCount(8);
  for (const [i, subject] of [
    /^Your First Meet sign-in link$/, /^Session A today: /, /^Meet week: choose your openers by Thursday$/, /^The platform is open$/,
    /^Soo is live in an hour$/, /^Soo just read your name$/, /^You finished your first meet$/, /^Your .+ results$/,
  ].entries()) await expect(list.nth(i).locator('.strong')).toHaveText(subject);
  await expect(page.getByRole('button', { name: 'Send each email to me' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('ops-emails.png'), fullPage: true });
  await page.getByRole('link', { name: 'Hide the emails' }).click();
  await expect(list).toHaveCount(0);
});

test('a made-up unsubscribe link changes nothing', async ({ page, request }) => {
  const bad = 'l=00000000-0000-0000-0000-000000000000&t=1765000000&s=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  expect((await request.post(`/api/unsubscribe?${bad}`, { form: { 'List-Unsubscribe': 'One-Click' }, maxRedirects: 0 })).status()).toBe(400);
  expect((await request.get(`/api/unsubscribe?${bad}`, { maxRedirects: 0 })).status()).toBe(400);
  const r = await page.goto(`/unsubscribe?${bad}`);
  expect(r!.status()).toBe(404);
  await expect(page.getByRole('button', { name: 'Turn off session reminders' })).toHaveCount(0);
});
