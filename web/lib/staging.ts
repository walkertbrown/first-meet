// Whether this is staging with its test sign-in on (plan 3.1). No imports, so anything can ask.
export const PRODUCTION_SERVICE = 'first-meet-web';

export function testSigninOn(env: Record<string, string | undefined> = process.env, host?: string | null) {
  if (env.STAGING_TEST_SIGNIN !== 'on') return false;
  const service = env.RENDER_SERVICE_NAME;
  if (service) return service !== PRODUCTION_SERVICE;
  // No service name: go by the request's host, which must be staging's or this computer.
  const h = (host ?? '').toLowerCase().split(':')[0];
  return h.includes('staging') || h === 'localhost' || h === '127.0.0.1';
}
