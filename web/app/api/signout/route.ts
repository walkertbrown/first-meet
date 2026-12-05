// POST /api/signout: "Sign out" (plan 5.22). The session cookie is cleared; then the landing page.
import { cookieHeader } from '@/lib/session';
import { seeOther } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST() {
  return seeOther('/', { 'set-cookie': cookieHeader('', 0) });
}
