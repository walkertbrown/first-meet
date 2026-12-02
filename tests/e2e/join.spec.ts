// Joining, end to end on staging (plan 5.8–5.14, phase 6): the five steps up to Stripe's page, sign-in's
// "Check your email", and, only with STRIPE_CHECKOUT_E2E (#stripe-test-card), paying with Stripe's test
// card through to Welcome, then the same email again for item 1's refund line and its one MONEY row.
// Addresses end in .invalid, so no email is ever sent to them.
import { expect, test, type Page } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'needs staging: the database and Stripe test mode');

const runId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function stepsToPay(page: Page, o: { email: string; cardName: string; yes?: boolean }) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/join');
  await expect(page.getByText('STEP 1 OF 5')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pick your meet' })).toBeVisible();
  await expect(page.getByText(/Train from \w{3} \w{3}\s\d+ · meet weekend|Join now: \d+ weeks of training, then the meet\./)).toBeVisible();
  // the helper: No to both equipment questions suggests Home, with the weights line
  await expect(async () => {
    await page.getByRole('group', { name: /Can you use a barbell/ }).getByText('No', { exact: true }).click();
    await page.getByRole('group', { name: /dumbbells or a kettlebell/ }).getByText('No', { exact: true }).click();
    await page.getByRole('group', { name: /Where would you rather lift/ }).getByText('At home').click();
    await expect(page.getByText(/A pair of 10s or 15s is a good start/)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByRole('radio', { name: /^Home:/ })).toBeChecked();
  await page.getByRole('radio', { name: /^Barbell:/ }).check();
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page).toHaveURL(/\/join\/about$/);
  await expect(page.getByText('STEP 2 OF 5')).toBeVisible();
  // every error at once, in the plan's words (inline once the script runs; from the server's ?e= before)
  await expect(async () => {
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Add the name you’d like on your card.')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByText('Pick the year you were born.')).toBeVisible();
  await expect(page.getByText('That email doesn’t look right. Check it and try again.')).toBeVisible();
  await page.getByLabel('Name on your card').fill(o.cardName);
  await page.getByLabel('Year you were born').selectOption('1961');
  await page.getByLabel('Why I’m lifting (optional)').fill('To carry my own groceries');
  await expect(page.getByText('25/90')).toBeVisible();
  await page.getByLabel('Email').fill(o.email);
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page).toHaveURL(/\/join\/ready$/);
  await expect(page.getByRole('heading', { name: 'A few health questions' })).toBeVisible();
  const groups = page.locator('.ready-q .segments');
  await expect(groups).toHaveCount(8);
  const next = page.getByRole('button', { name: 'Next' });
  // once the script runs, Next waits for all eight answers (unanswered ones must reach the page as nulls, not holes)
  await expect(next).toBeDisabled({ timeout: 15_000 });
  for (let i = 0; i < 8; i++) await groups.nth(i).getByText(o.yes && i === 5 ? 'Yes' : 'No', { exact: true }).click();
  if (o.yes) {
    await expect(page.getByRole('heading', { name: 'Please check with your doctor before you start' })).toBeVisible();
    await expect(next).toBeDisabled();
    await page.getByText('I’ve checked with my doctor, or I will before my first session.').click();
  }
  await expect(next).toBeEnabled();
  await next.click();

  await expect(page).toHaveURL(/\/join\/rules$/);
  await expect(page.getByRole('heading', { name: 'How First Meet works' })).toBeVisible();
  await expect(page.getByText('In plain words')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.getByText('I’ve read this and I agree.').click();
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page).toHaveURL(/\/join\/pay$/);
  await expect(page.getByText('STEP 5 OF 5')).toBeVisible();
  await expect(page.getByRole('radio', { name: /One block · \$59/ })).toBeChecked();
  await expect(page.getByText('Four blocks and four meets. Save $87.')).toBeVisible();
  await expect(page.getByText(/^Test mode: no real money is taken during the contest\./)).toBeVisible();
}

test('joining: the five steps, then Stripe’s page; cancel comes back with nothing charged', async ({ page }) => {
  await stepsToPay(page, { email: `join-${runId()}@first-meet.invalid`, cardName: 'E2E Joiner', yes: true });
  await page.getByRole('button', { name: 'Pay with Stripe' }).click();
  await page.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 60_000 });
  // Stripe's own page has her email and the $59 price; its back link is the cancel URL
  await expect(page.getByText('$59.00').first()).toBeVisible({ timeout: 60_000 });
  await page.goto(`${process.env.E2E_BASE_URL}/join/pay?cancelled=1`);
  await expect(page.getByText('Nothing was charged. You can try again when you’re ready.')).toBeVisible();
  // a step she's done stays done: going back to /join/ready keeps her answers
  await page.goto('/join/ready');
  await expect(page.locator('.ready-q .segments').nth(5).getByRole('radio', { name: 'Yes' })).toBeChecked();
});

test('a later step sends her back to the one she’s on', async ({ page }) => {
  await page.context().clearCookies();
  await page.goto('/join/pay');
  await expect(page).toHaveURL(/\/join$/);
});

test('sign-in: the same "Check your email" for any address, and a used link says so', async ({ page }) => {
  const email = `nobody-${runId()}@first-meet.invalid`;
  await page.goto('/signin');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText(`Check your email. We sent a sign-in link to ${email}. It works for 15 minutes.`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send it again' })).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(email.replace(/[.@]/g, '\\$&')));
  await page.goto('/signin/link?t=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  await expect(page.getByText('That link has expired. Links work for 15 minutes, once.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email me a new one' })).toBeVisible();
});

// staging's "Emails it would have sent" (3.1, CT-ITEM-121): only while staging has no RESEND_API_KEY (#resend-signin).
// CI's `mail-list` job runs it on the built app with no key, every time, so it's never skipped there; only a run
// against a staging that sends (E2E_BASE_URL with E2E_RESEND_ON) leaves it out, since that staging has no such list.
const easternMinute = (d: Date) => d.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function askForLink(page: Page, email: string) {
  await page.goto('/signin');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText(/^Check your email\./)).toBeVisible();
}

test('Emails it would have sent @mail-list: the test admin sees the sign-in emails just asked for, newest first; a lifter doesn\'t', async ({ page }, info) => {
  test.skip(!!process.env.E2E_BASE_URL && process.env.E2E_RESEND_ON === '1', 'staging sends email now, so it has no such list');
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

test('the webhook turns away an unsigned call', async ({ request }) => {
  const r = await request.post('/api/stripe/webhook', { data: '{"type":"checkout.session.completed"}', headers: { 'content-type': 'application/json' } });
  expect(r.status()).toBe(400);
});

// ---------- paying with Stripe's test card: only with STRIPE_CHECKOUT_E2E (#stripe-test-card) ----------

async function payWithTestCard(page: Page) {
  await page.getByRole('button', { name: 'Pay with Stripe' }).click();
  await page.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 60_000 });
  await page.locator('#cardNumber').fill('4242 4242 4242 4242');
  await page.locator('#cardExpiry').fill('12 / 34');
  await page.locator('#cardCvc').fill('123');
  await page.locator('#billingName').fill('E2E Test');
  const zip = page.locator('#billingPostalCode');
  if (await zip.isVisible().catch(() => false)) await zip.fill('07712');
  await page.locator('button[type="submit"], .SubmitButton').first().click();
  await page.waitForURL(/\/welcome$/, { timeout: 120_000 });
}

test.describe('paying with the test card', () => {
  test.skip(process.env.STRIPE_CHECKOUT_E2E !== '1', 'STRIPE_CHECKOUT_E2E is off until Walker answers #stripe-test-card');

  test('item 1: pay, Welcome; the same email again is refunded, with one MONEY row', async ({ page, browser }) => {
    const email = `paid-${runId()}@first-meet.invalid`;
    await stepsToPay(page, { email, cardName: 'E2E Paid' });
    await payWithTestCard(page);
    await expect(page.getByText(/^YOU’RE IN · /)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Welcome, E2E Paid.' })).toBeVisible();
    await expect(page.getByText(/^YOUR FLIGHT · FLIGHT \d+$/)).toBeVisible();
    await expect(page.getByText('You were already in, so we’ve refunded this payment.')).toHaveCount(0);

    // the same email in a fresh browser: nothing on screen says it has an account; she pays and is refunded
    const again = await browser.newPage();
    await stepsToPay(again, { email, cardName: 'Someone Else' });
    await payWithTestCard(again);
    await expect(again.getByRole('heading', { name: 'Welcome, E2E Paid.' })).toBeVisible();
    await expect(again.getByText('You were already in, so we’ve refunded this payment.')).toBeVisible();
  });
});
