// Staging's "Emails it would have sent" (3.1, CT-ITEM-121): the list shows only while nothing can be sent (no
// RESEND_API_KEY). It runs in CI's `mail-list` job, on the built app with its own database and no key, where
// E2E_MAIL_LIST=1; that job fails unless this test passed, so it is never skipped quietly. Staging itself has a
// Resend key now and sends, so it has no such list, and the staging run leaves this out.
import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.E2E_MAIL_LIST !== '1', 'runs in the mail-list job: the built app with no RESEND_API_KEY');

const runId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const easternMinute = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function askForLink(page: Page, email: string) {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText(/^Check your email\./)).toBeVisible();
}

test('Emails it would have sent @mail-list: the test admin sees the sign-in emails just asked for, newest first; a lifter doesn\'t', async ({ page }, info) => {
  const older = `logged-${runId()}@first-meet.invalid`, newer = `logged-${runId()}@first-meet.invalid`;
  const asked = new Date();
  await askForLink(page, older);
  await page.context().clearCookies();
  await askForLink(page, newer);
  await page.context().clearCookies();

  // nobody signed in, and a signed-in lifter, never see the list
  await page.goto('/signin/test');
  await expect(page.getByRole('heading', { name: 'Test sign-in' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Emails it would have sent' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in as a test lifter', exact: true }).click();
  await page.waitForLoadState();
  await page.goto('/signin/test');
  await expect(page.getByRole('heading', { name: 'Test sign-in' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Emails it would have sent' })).toHaveCount(0);
  await expect(page.locator('[data-test="logged-email"]')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('mail-list-lifter.png'), fullPage: true });
  await page.context().clearCookies();

  await page.goto('/signin/test');
  await page.getByRole('button', { name: 'Sign in as the test admin' }).click();
  await expect(page).toHaveURL(/\/ops/);
  // the mailer logs them within a few seconds
  const rows = page.locator('[data-test="logged-email"]');
  await expect(async () => {
    await page.goto('/signin/test');
    await expect(page.getByRole('heading', { name: 'Emails it would have sent' })).toBeVisible({ timeout: 3000 });
    await expect(rows.nth(0)).toContainText(`${newer} · `, { timeout: 2000 });
    await expect(rows.nth(1)).toContainText(`${older} · `, { timeout: 2000 });
  }).toPass({ timeout: 60_000 });
  await page.screenshot({ path: info.outputPath('mail-list-admin.png'), fullPage: true });

  // at most 20, newest first
  expect(await rows.count()).toBeLessThanOrEqual(20);
  // "<to> · <subject> · <time>", the time in Eastern time
  const line = (await rows.nth(0).locator('strong').innerText()).trim();
  const minutes = [-1, 0, 1, 2].map(m => easternMinute(new Date(asked.getTime() + m * 60_000)));
  expect(minutes.some(m => line.endsWith(` · ${m}`)), `${line} is in Eastern time (${minutes.join(' / ')})`).toBe(true);
  // its link is a tap target, 44 px or taller
  const link = rows.nth(0).getByRole('link', { name: /\/join$|\/signin\/link/ }).first();
  await expect(link).toBeVisible();
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

