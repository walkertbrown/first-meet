// Every e2e test's browser, with the site's big fixed files served from this repo (the Playner, Dec 3: Render's 5 GB
// of December bandwidth went on test traffic). The pose model and its wasm are about 24.5 MB per fresh browser, and
// the tests run against staging on every push. When E2E_BASE_URL points at a remote site, /models/ and /fonts/ come
// from web/public, byte for byte what that site serves (CI waits for staging to run this commit first), so nothing
// tested changes: the page still requests them, and `page.on('request')` still sees each request.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test as base, type Browser, type BrowserContext } from '@playwright/test';

export { expect } from '@playwright/test';
export type { Browser, Locator, Page } from '@playwright/test';

const PUBLIC = join(__dirname, '../../web/public');
const LOCAL = /^\/(models|fonts)\/[\w./-]+$/;
const TYPES: Record<string, string> = {
  wasm: 'application/wasm', js: 'text/javascript', mjs: 'text/javascript', task: 'application/octet-stream',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf',
};
const served = new WeakSet<BrowserContext>();

/** Answer the site's /models/ and /fonts/ from web/public in this context; anything not in the repo goes to the site. */
export async function serveLocal(ctx: BrowserContext) {
  const site = process.env.E2E_BASE_URL;
  if (!site || served.has(ctx)) return;
  served.add(ctx);
  const origin = new URL(site).origin;
  await ctx.route(u => u.origin === origin && LOCAL.test(u.pathname) && !u.pathname.includes('..'), async route => {
    const path = new URL(route.request().url()).pathname;
    let body: Buffer;
    try { body = await readFile(join(PUBLIC, path)); } catch { return route.continue(); }
    await route.fulfill({
      status: 200, body,
      headers: { 'content-type': TYPES[path.split('.').pop()!] ?? 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', 'x-e2e-local': '1' },
    });
  });
}

export const test = base.extend<object, { browser: Browser }>({
  // contexts a test opens itself (for a time zone, a colour scheme, a second phone) get the same local files
  browser: [async ({ browser }, run) => {
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (o) => { const c = await newContext(o); await serveLocal(c); return c; };
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (o) => { const p = await newPage(o); await serveLocal(p.context()); return p; };
    await run(browser);
  }, { scope: 'worker' }],
  context: async ({ context }, run) => { await serveLocal(context); await run(context); },
});
