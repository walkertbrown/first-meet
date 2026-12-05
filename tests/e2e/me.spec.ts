// Me / Settings (plan 5.22) end to end, as a demo lifter at 320 px: the page title is her card
// name; a card field opens, "Save" shows "Saved" and it's kept; "Less motion" and "Lights down"
// apply to the page at once and stay after a reload; three day toggles; the visibility cards;
// "Delete my videos" and its sheet; "Delete my account" needs DELETE typed, then she's signed out.
import { expect, test } from './fixtures';

test.skip(!process.env.E2E_BASE_URL, 'needs a site with its database');

test('me: her card, sound and motion, days, videos, and deleting her account (5.22)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/demo');
  await page.getByLabel('Name on your card').fill('Rosa E2E');
  await page.getByRole('button', { name: 'Try training' }).click();
  await expect(page).toHaveURL(/\/today$/);

  await page.getByRole('link', { name: 'Me' }).first().click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rosa E2E');
  for (const h of ['Your card', 'Your lifting', 'Sound and motion', 'Emails', 'Who can see my meet videos', 'Your corner link'])
    await expect(page.getByRole('heading', { name: h })).toBeVisible();
  await expect(page.getByText('You can switch until week 8.')).toBeVisible();
  await expect(page.getByText('Meet weekend emails always come.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Rules' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Privacy' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // a card field opens; Save shows Saved, and it's kept
  await page.getByRole('button', { name: /^Hometown/ }).click();
  await page.getByLabel('Hometown').fill('Tucson');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Saved' })).toBeVisible();

  // sound and motion apply at once
  await page.getByRole('radio', { name: 'Less motion' }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByRole('radio', { name: 'Lights down' }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('switch', { name: 'Spoken commands' }).uncheck({ force: true });
  await expect(page.getByText('Saved').first()).toBeVisible();

  // the days: seven toggles, three on
  await expect(page.locator('.me-day-row input')).toHaveCount(7);
  await expect(page.locator('.me-day-row input:checked')).toHaveCount(3);

  // who sees her meet videos
  await page.getByRole('radio', { name: /My flight/ }).check({ force: true });

  await page.reload();
  await expect(page.getByRole('button', { name: /^Hometown\s*Tucson$/ })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('switch', { name: 'Spoken commands' })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: /My flight/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Less motion' })).toBeChecked();

  // Delete my videos: the sheet, Keep them closes it; Delete my videos says it's done
  await page.getByRole('button', { name: 'Delete my videos' }).click();
  const v = page.getByRole('dialog', { name: 'Delete all your videos?' });
  await expect(v).toContainText('Your lights and numbers stay.');
  await v.getByRole('button', { name: 'Keep them' }).click();
  await expect(v).toBeHidden();
  await page.getByRole('button', { name: 'Delete my videos' }).click();
  await v.getByRole('button', { name: 'Delete my videos' }).click();
  await expect(page.getByText('Your videos are deleted.')).toBeVisible();

  // Delete my account: off until DELETE is typed, then signed out
  await page.getByRole('button', { name: 'Cancel and delete my account' }).click();
  const a = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(a).toContainText('On the board you’ll show as ‘A lifter’.');
  const del = a.getByRole('button', { name: 'Delete my account' });
  await expect(del).toBeDisabled();
  await a.getByLabel('Type DELETE to confirm').fill('delete');
  await expect(del).toBeDisabled();
  await a.getByLabel('Type DELETE to confirm').fill('DELETE');
  await del.click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/me');
  await expect(page).toHaveURL(/\/signin/);
});
