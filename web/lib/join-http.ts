// Small helpers the join and sign-in routes share.
import { clearJoinCookie, encodeJoin, joinCookieHeader, type JoinState } from '@/lib/join';

export const seeOther = (location: string, cookies: string[] = []) => {
  const h = new Headers({ location });
  for (const c of cookies) h.append('set-cookie', c);
  return new Response(null, { status: 303, headers: h });
};

export const joinCookie = (s: Omit<JoinState, 'exp'>) => { const j = encodeJoin(s); return joinCookieHeader(j.value, j.maxAge); };
export { clearJoinCookie };

/** A fetch from the page's script asks for JSON; a plain form post gets a redirect. */
export const wantsJson = (req: Request) => req.headers.get('x-fm-fetch') === '1';
