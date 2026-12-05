// /flight (plan 5.21) end to end: a demo lifter's Flight 12, the six made-up flightmates plus her,
// three dots each, and on a session day "Cheer" on today's finishers: the sheet, one tap, and the row
// shows what she sent. Fits a 320 px phone. Needs the database (E2E_BASE_URL).
import { expect, test } from './fixtures';

test.skip(!process.env.E2E_BASE_URL, 'needs a site with its database');

test('flight: Flight 12, her flightmates and their dots, Cheer on today’s finishers (5.21)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('Rosa E2E');
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);

  await page.getByRole('link', { name: 'Flight' }).first().click();
  await expect(page).toHaveURL(/\/flight$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Flight 12');
  await expect(page.getByText(/^7 women in (Barbell|Home), started [A-Z][a-z]{2} \d{1,2}, \d{4}\.$/)).toBeVisible();

  const rows = page.locator('[data-test="flight-mates"] > li');
  await expect(rows).toHaveCount(7);
  await expect(rows.last()).toContainText('Rosa (you)');
  for (const label of await page.locator('.dots').evaluateAll(els => els.map(e => e.getAttribute('aria-label'))))
    expect(label).toMatch(/^[0-3] of 3 sessions done this week$/);
  // no messages, no profiles, no photos
  await expect(page.locator('img, textarea, input')).toHaveCount(0);

  // nothing wider than the phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // Monday, Wednesday and Friday (Eastern) the demo has finishers today; other days, no Cheer at all
  const cheer = page.getByRole('button', { name: 'Cheer', exact: true });
  const day = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' });
  if (!['Mon', 'Wed', 'Fri'].includes(day)) { await expect(cheer).toHaveCount(0); return; }
  const n = await cheer.count();
  expect(n).toBeGreaterThan(0);
  const name = (await rows.filter({ has: cheer }).first().locator('.mate-who .strong').textContent())!;
  const row = rows.filter({ has: page.locator('.mate-who .strong', { hasText: new RegExp(`^${name}$`) }) });
  await row.getByRole('button', { name: 'Cheer', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: `Cheer for ${name}` });
  await expect(sheet).toContainText(`Cheer ${name} · today’s session`);
  await sheet.getByRole('button', { name: 'Strong!' }).click();
  await expect(sheet).toBeHidden();
  await expect(row.locator('.cheer-btn.sent')).toHaveText('Strong!');
  await expect(cheer).toHaveCount(n - 1);
});
