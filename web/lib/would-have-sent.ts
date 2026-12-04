// Staging's "Emails it would have sent" (plan 3.1, The Playner Dec 1): while RESEND_API_KEY isn't set, an
// admin on staging's /signin/test sees the last 20 emails the mailer logged instead of sending, so the
// sign-in link, the welcome email and the second-device sign-in can be checked before #resend-signin.
// Production never shows it, and no public page shows a link.
import { sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { testSigninOn } from '@/lib/staging';

export const WOULD_HAVE_SENT_TITLE = 'Emails it would have sent';
export const WOULD_HAVE_SENT_MOST = 20;

/** On staging (the test sign-in's own rule), and only while no email can be sent. */
export function wouldHaveSentOn(env: Record<string, string | undefined> = process.env, host?: string | null) {
  return !env.RESEND_API_KEY && testSigninOn(env, host);
}

export type LoggedEmail = { id: string; to: string; subject: string; body: string; at: Date };

/** The last emails the mailer logged instead of sending (`no_key`), newest first. */
export async function loggedEmails(db: Db, most = WOULD_HAVE_SENT_MOST): Promise<LoggedEmail[]> {
  const rows = await db.execute<{ id: string; to: string | null; subject: string; body: string; at: string | Date }>(sql`
    select e.id, coalesce(e.to_email, l.email) as to, e.subject, e.body, e.created_at as at
    from emails e left join lifters l on l.id = e.lifter_id
    where e.status = 'no_key'
    order by e.created_at desc, e.id desc
    limit ${most}`);
  return rows.map(r => ({ id: r.id, to: r.to ?? '(no address)', subject: r.subject, body: r.body, at: new Date(r.at) }));
}

/** "<to> · <subject> · <time>", the time in the meet's Eastern time like /ops. */
export function loggedEmailLine(e: Pick<LoggedEmail, 'to' | 'subject' | 'at'>) {
  const at = e.at.toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `${e.to} · ${e.subject} · ${at}`;
}

/** A body's lines, each split into text and links, so a link is its own tap target. */
export function bodyParts(body: string): { text?: string; href?: string }[][] {
  return body.split('\n').map(line => {
    const parts: { text?: string; href?: string }[] = [];
    let last = 0;
    for (const m of line.matchAll(/https?:\/\/[^\s<>"]+/g)) {
      const href = m[0].replace(/[.,;:!?)]+$/, ''); // a sentence's last mark isn't part of the link
      if (m.index! > last) parts.push({ text: line.slice(last, m.index) });
      parts.push({ href });
      last = m.index! + href.length;
    }
    if (last < line.length) parts.push({ text: line.slice(last) });
    return parts;
  });
}
