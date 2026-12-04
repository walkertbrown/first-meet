// The site's own address (plan 2.1): every link in an email is built from SITE_URL. On Render (production and
// staging) the app won't start without it (scripts/site-url-check.mjs), and no link is ever built from the
// request's Host or X-Forwarded-Host. Off Render (dev, CI), the request's own URL, or localhost for jobs.

/** True on a Render service: Render sets RENDER=true on every one. */
export const onRender = (env: NodeJS.ProcessEnv = process.env) => env.RENDER === 'true';

/** SITE_URL's origin ("https://first-meet-web.onrender.com"), or null when it isn't set. */
export function siteUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const v = env.SITE_URL?.trim();
  return v ? new URL(v).origin : null;
}

/** SITE_URL, or off Render the fallback; on Render without it, an error, never a guess. */
export function siteUrlOr(fallback: () => string, env: NodeJS.ProcessEnv = process.env): string {
  const s = siteUrl(env);
  if (s) return s;
  if (onRender(env)) throw new Error('SITE_URL is not set');
  return fallback();
}
