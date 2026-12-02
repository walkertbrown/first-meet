import { headers } from 'next/headers';
import { remakeOn } from '@/lib/card/clip-remake';
import { notFound } from 'next/navigation';
import { Footer, Wordmark } from '@/components/chrome';
import { db, hasDb } from '@/db';
import { currentViewer } from '@/lib/roles';
import { WOULD_HAVE_SENT_TITLE, bodyParts, loggedEmailLine, loggedEmails, wouldHaveSentOn } from '@/lib/would-have-sent';
import { GOOD_PRESSES_LABEL, OVER_CAP_LABEL, REMAKE_FAULT_LABEL, SPOT_SCENE_LABEL, WINDOW_BUTTONS, testMeetExists, testSigninOn } from '@/lib/test-signin';

// Staging's test accounts (plan 3.1). Anywhere else this page doesn't exist.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test sign-in', robots: { index: false } };

export default async function Page() {
  const host = (await headers()).get('host');
  if (!testSigninOn(process.env, host)) notFound();
  const testMeet = hasDb() && await testMeetExists(db());
  // "Emails it would have sent" (3.1): admins only, and only while nothing can be sent
  const viewer = hasDb() && wouldHaveSentOn(process.env, host) ? await currentViewer(db()) : null;
  const logged = viewer?.isAdmin ? await loggedEmails(db()) : null;
  return (
    <div className="wrap page">
      <header className="topbar"><Wordmark /></header>
      <main className="prose">
        <h1 className="page-title">Test sign-in</h1>
        <p className="small">Staging only. These accounts are made up, and production has no such page.</p>
        <form method="post" action="/api/signin/test" className="stack">
          <button className="btn" name="who" value="referee" type="submit">Sign in as the test referee</button>
          <button className="btn ghost" name="who" value="admin" type="submit">Sign in as the test admin</button>
          <button className="btn ghost" name="who" value="lifter" type="submit">Sign in as a test lifter</button>
          <button className="btn ghost" name="who" value="meetweek" type="submit">Sign in as a test lifter in meet week</button>
          <button className="btn ghost" name="who" value="meetweek-home" type="submit">Sign in as a test lifter in meet week, Home</button>
          <button className="btn ghost" name="who" value="demo-totaled" type="submit">Sign in as a demo lifter who has totaled</button>
          {testMeet && <button className="btn ghost" name="who" value="hour-now" type="submit">Set the test meet&apos;s flight hour now</button>}
          {testMeet && Object.entries(WINDOW_BUTTONS).map(([v, label]) => (
            <button key={v} className="btn ghost" name="who" value={v} type="submit">{label}</button>
          ))}
          {testMeet && remakeOn() && <button className="btn ghost" name="who" value="good-presses" type="submit">{GOOD_PRESSES_LABEL}</button>}
          {testMeet && remakeOn() && <button className="btn ghost" name="who" value="remake-fault" type="submit">{REMAKE_FAULT_LABEL}</button>}
          {testMeet && <button className="btn ghost" name="who" value="spot-scene" type="submit">{SPOT_SCENE_LABEL}</button>}
          {testMeet && <button className="btn ghost" name="who" value="frames-over-cap" type="submit">{OVER_CAP_LABEL}</button>}
        </form>
        {logged && (
          <section className="would-have-sent" aria-labelledby="would-have-sent">
            <h2 id="would-have-sent" className="sheet-title">{WOULD_HAVE_SENT_TITLE}</h2>
            {logged.length === 0 && <p className="small">None yet.</p>}
            {logged.map(e => (
              <article key={e.id} className="logged-email" data-test="logged-email">
                <p className="small"><strong>{loggedEmailLine(e)}</strong></p>
                {bodyParts(e.body).map((line, i) => (
                  <p key={i} className="body">
                    {line.map((p, j) => p.href ? <a key={j} className="link" href={p.href}>{p.href}</a> : <span key={j}>{p.text}</span>)}
                  </p>
                ))}
              </article>
            ))}
          </section>
        )}
      </main>
      <Footer />
    </div>
  );
}
