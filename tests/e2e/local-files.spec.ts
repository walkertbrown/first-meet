// The e2e browsers take the site's /models/ and /fonts/ from this repo when they test a remote site (fixtures.ts;
// the Playner, Dec 3: Render's bandwidth). The page still asks for them; Render never sends them.
import { expect, test } from './fixtures';

test.skip(!process.env.E2E_BASE_URL, 'only a remote site is served from the repo');

test('the pose files come from the repo, in the test\'s page and in a context it opens itself', async ({ page, browser }) => {
  const fetched = (p: typeof page) => p.evaluate(async () => {
    const r = await fetch('/models/pose_landmarker_full.task');
    return { local: r.headers.get('x-e2e-local'), bytes: (await r.arrayBuffer()).byteLength, type: r.headers.get('content-type') };
  });
  await page.goto('/healthz');
  expect(await fetched(page)).toEqual({ local: '1', bytes: 9398198, type: 'application/octet-stream' });
  const ctx = await browser.newContext({ timezoneId: 'Pacific/Auckland' });
  const other = await ctx.newPage();
  await other.goto('/healthz');
  expect((await fetched(other)).local).toBe('1');
  const wasm = await other.evaluate(async () => (await fetch('/models/wasm/vision_wasm_internal.wasm')).headers.get('content-type'));
  expect(wasm).toBe('application/wasm');
  await ctx.close();
});
