// Before the web service starts (plan 2.1): on Render, SITE_URL must be set to an https address, or the app
// won't start. Off Render (dev, CI) there's nothing to check.
const env = process.env;
if (env.RENDER === 'true') {
  let ok = false;
  try { ok = new URL(env.SITE_URL ?? '').protocol === 'https:'; } catch { /* not a URL */ }
  if (!ok) {
    console.error('SITE_URL is not set to an https address. First Meet builds every email link from it (plan 2.1), so it will not start without it.');
    process.exit(1);
  }
}
