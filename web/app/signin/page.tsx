import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { BusySubmit } from '@/components/join-forms';
import { JoinShell } from '@/components/join-shell';
import { SENT_COOKIE } from '@/lib/auth';
import { SIGNIN_WORDS } from '@/lib/join-words';
import { readSigned } from '@/lib/session';
import '../try.css';
import '../platform.css';
import '../join.css';

// Sign in (plan 5.13): "Email me a link". The same "Check your email" whether or not there's an account.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign in' };

export default async function SigninPage({ searchParams }: { searchParams: Promise<{ sent?: string; expired?: string; e?: string }> }) {
  const q = await searchParams;
  const sent = q.sent === '1' ? readSigned<{ e: string; exp: number }>((await cookies()).get(SENT_COOKIE)?.value) : null;
  if (sent && sent.exp > Date.now()) {
    return (
      <JoinShell>
        <h1 className="page-title">{SIGNIN_WORDS.title}</h1>
        <p className="body-l" role="status">{SIGNIN_WORDS.sent(sent.e)}</p>
        <form method="post" action="/api/signin/link" className="try-actions">
          <input type="hidden" name="email" value={sent.e} />
          <BusySubmit rest={SIGNIN_WORDS.again} ing={SIGNIN_WORDS.sending} ghost />
        </form>
      </JoinShell>
    );
  }
  const expired = q.expired === '1';
  return (
    <JoinShell>
      <h1 className="page-title">{SIGNIN_WORDS.title}</h1>
      {expired && <p className="body-l" role="status">{SIGNIN_WORDS.expired}</p>}
      <form className="join-form" method="post" action="/api/signin/link">
        <div className="field">
          <label className="field-label" htmlFor="f-email">{SIGNIN_WORDS.email}</label>
          <input className="input" id="f-email" type="email" name="email" maxLength={254} autoComplete="email" inputMode="email" required
            aria-invalid={q.e === 'email' || undefined} aria-describedby={q.e === 'email' ? 'e-email' : undefined} autoFocus={q.e === 'email'} />
          {q.e === 'email' && <p className="field-error" id="e-email">{SIGNIN_WORDS.badEmail}</p>}
        </div>
        <div className="try-actions">{expired ? <BusySubmit rest={SIGNIN_WORDS.newOne} ing={SIGNIN_WORDS.sending} /> : <BusySubmit rest={SIGNIN_WORDS.send} ing={SIGNIN_WORDS.sending} />}</div>
      </form>
    </JoinShell>
  );
}
