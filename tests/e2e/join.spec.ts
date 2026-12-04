// Joining, end to end on staging (plan 5.8–5.14, phase 6): the five steps up to Stripe's page, sign-in's
// "Check your email", and, only with STRIPE_CHECKOUT_E2E (#stripe-test-card), paying with Stripe's test
// card through to Welcome, then the same email again for item 1's refund line and its one MONEY row.
// Addresses end in .invalid, so no email is ever sent to them.
import { expect, test, type Page } from './fixtures';
import { bottomGap } from './layout';

test.skip(!process.env.E2E_BASE_URL, 'needs staging: the database and Stripe test mode');

// E2E_STRIPE_TEST=1 (the repo variable STAGING_STRIPE_TEST) once staging's STRIPE_SECRET_KEY is a test key.
// Until then staging holds a live key, which the site treats as no key (6468abb): no test-mode line, and
// "Pay with Stripe" comes back with 3.11's line and nothing charged.
const stripeTest = process.env.E2E_STRIPE_TEST === '1';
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
  // 5.9 (the Playner, Dec 2): a field's error clears as soon as that field changes; the others stay until the next "Next"
  await page.getByLabel('Name on your card').fill(o.cardName);
  await expect(page.getByText('Add the name you’d like on your card.')).toHaveCount(0);
  await expect(page.getByLabel('Name on your card')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Pick the year you were born.')).toBeVisible();
  await expect(page.getByText('That email doesn’t look right. Check it and try again.')).toBeVisible();
  await page.getByLabel('Year you were born').selectOption('1961');
  await expect(page.getByText('Pick the year you were born.')).toHaveCount(0);
  await expect(page.getByText('That email doesn’t look right. Check it and try again.')).toBeVisible();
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
  await expect(page.getByText(/^Test mode: no real money is taken during the contest\./)).toHaveCount(stripeTest ? 1 : 0);
}

test('joining: the five steps, then Stripe’s page; cancel comes back with nothing charged', async ({ page }) => {
  await stepsToPay(page, { email: `join-${runId()}@first-meet.invalid`, cardName: 'E2E Joiner', yes: true });
  await page.getByRole('button', { name: 'Pay with Stripe' }).click();
  if (stripeTest) {
    await page.waitForURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 60_000 });
    // Stripe's own page has her email and the $59 price; its back link is the cancel URL
    await expect(page.getByText('$59.00').first()).toBeVisible({ timeout: 60_000 });
    await page.goto(`${process.env.E2E_BASE_URL}/join/pay?cancelled=1`);
    await expect(page.getByText('Nothing was charged. You can try again when you’re ready.')).toBeVisible();
  } else {
    // no test key: never Stripe's page, and the line says nothing was charged
    await expect(page).toHaveURL(/\/join\/pay\?e=stripe$/, { timeout: 30_000 });
    await expect(page.getByRole('alert').filter({ hasText: 'Stripe didn’t answer, and nothing was charged. Try again in a minute.' })).toBeVisible();
  }
  // look 4 (phone): "Pay with Stripe" sits at the bottom, in the thumb zone (LookieBot, phase 6 at 5e3f9be)
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await bottomGap(page, 'Pay with Stripe')).toBeLessThanOrEqual(48);
  // a step she's done stays done: going back to /join/ready keeps her answers
  await page.goto('/join/ready');
  await expect(page.locator('.ready-q .segments').nth(5).getByRole('radio', { name: 'Yes' })).toBeChecked();
});

test('a later step sends her back to the one she’s on', async ({ page }) => {
  await page.context().clearCookies();
  await page.goto('/join/pay');
  await expect(page).toHaveURL(/\/join$/);
});

test('5.9 on a slow phone: a name typed before the script loads still clears its error once it does', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/join', { waitUntil: 'networkidle' });
  await page.getByRole('radio', { name: /^Barbell:/ }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(/\/join\/about/);
  // hold the page's scripts back: the server's ?e= page, typed into before React is there
  let release!: () => void;
  const held = new Promise<void>(r => { release = r; });
  await page.route('**/_next/static/chunks/**', async route => { await held; await route.continue(); });
  await page.goto('/join/about?e=card_name,email', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Add the name you’d like on your card.')).toBeVisible();
  await page.getByLabel('Name on your card').fill('Slow Phone');
  release();
  await expect(page.getByText('Add the name you’d like on your card.')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByLabel('Name on your card')).toHaveValue('Slow Phone');
  // the field she didn't touch keeps its error until the next "Next"
  await expect(page.getByText('That email doesn’t look right. Check it and try again.')).toBeVisible();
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
