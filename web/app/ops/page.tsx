import '../referee.css';
import Link from 'next/link';
import { notSameLifter } from '@/lib/referee/spot';
import { AutoRefresh } from '@/components/auto-refresh';
import { Footer, Wordmark } from '@/components/chrome';
import { db } from '@/db';
import { budgetsFromEnv } from '@/lib/dispatcher';
import { emailLimitLine, emailsFailed } from '@/lib/email';
import { requireRole } from '@/lib/guard';
import { commitsDiffer, opsNumbers, opsSections } from '@/lib/ops';
import { botOps } from '@/lib/referee/bot';
import { statusMessage } from '@/lib/meet-control';
import { failedRemakes, remakeOn } from '@/lib/card/clip-remake';
import { botRows, notRunningLine, TEST_ANSWER_CHOICES } from '@/lib/referee/ops-words';
import { refundFailures, refundRows } from '@/lib/join';
import { refundRowWords } from '@/lib/ops-money';
import { lastTestEmails, remindersDroppedToday, sampleEmails } from '@/lib/reminders';

// /ops (plan 2.4, 5.39): how the judge is running. Admins only (an email in ADMIN_EMAILS).
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Ops', robots: { index: false } };

const at = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });

const TEST_NOTE: Record<string, string> = {
  sent: 'Sent. Resend’s ids are below.',
  nokey: 'No RESEND_API_KEY: nothing was sent.',
  limit: 'Not sent: it would pass today’s email limit.',
  noaddress: 'Your account has no email address.',
};

export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string; test?: string }> }) {
  await requireRole('admin');
  const q = await searchParams;
  const budgets = budgetsFromEnv();
  const n = await opsNumbers(db(), budgets);
  const bot = await botOps(db());
  const sections = [...opsSections(n, budgets, bot.on), { eyebrow: 'REFEREE BOT', rows: botRows(bot) }];
  const botLine = notRunningLine(bot);
  // The Playner, Nov 28: at the day's limit, say so, with the count not sent
  const mailLine = await emailLimitLine(db());
  // The Playner, Dec 1: an email tried four more times, or refused outright, counts here
  const mailFailed = await emailsFailed(db());
  // the status message is written on meet control (5.7, The Playner, Nov 28): /ops links to it
  const said = await statusMessage(db());
  // 3.4d step 8: a sure "not the same lifter" shows here for admins and does nothing automatic
  const notSame = await notSameLifter(db());
  // item 119: a clip made again for her changed end card failed twice; she keeps the old one
  const oldTotals = remakeOn() ? await failedRemakes(db()) : [];
  const clipsFailed = n.clipsFailed + oldTotals.length;
  // 5.39 MONEY (approved Dec 1): each already-in refund, newest first; a refund Stripe refused counts under ERRORS
  const refunds = await refundRows(db());
  const refundsFailed = await refundFailures(db());
  // phase 8, piece 20: reminders dropped past their time, and the test emails
  const remindersDropped = await remindersDroppedToday(db());
  const tests = await lastTestEmails(db());
  const showing = q.show === 'emails';
  return (
    <div className="wrap page desk">
      <AutoRefresh everyMs={10_000} />
      <header className="topbar"><Wordmark /></header>
      <main>
        <h1 className="page-title">Ops</h1>
        {commitsDiffer(n.commits) && <p className="ops-warn strong" role="alert">Judge and web are on different commits</p>}
        {botLine && <p className="ops-warn strong" role="alert">{botLine}</p>}
        <p className="small ops-status">
          {said && <>On /status: {said.title || said.sentence} · </>}
          <Link href="/host/control#c-status">Write the status message</Link>
        </p>
        <div className="ops-grid">
          {sections.map(s => (
            <section key={s.eyebrow} className="ops-section" aria-labelledby={`ops-${s.eyebrow.replace(/\W+/g, '-')}`}>
              <h2 className="eyebrow" id={`ops-${s.eyebrow.replace(/\W+/g, '-')}`}>{s.eyebrow}</h2>
              <dl>
                {s.rows.map(r => r.line ? (
                  // B: Body in --ink, no badge and no colour (look 5.14f)
                  <div key={r.label} className="ops-row ops-line"><dd className="body">{r.label}</dd></div>
                ) : (
                  <div key={r.label} className="ops-row">
                    <dt>{r.label}</dt>
                    <dd className={r.over ? 'num ops-over' : 'num'}>{r.value}{r.over ? ' over' : null}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          {bot.testAnswersAllowed && (
            <section className="ops-section" aria-labelledby="ops-test-answers">
              <h2 className="eyebrow" id="ops-test-answers">STAGING</h2>
              <form method="post" action="/api/ops/referee-test-answers" className="ops-choice">
                <fieldset>
                  <legend>Referee bot test answers</legend>
                  {TEST_ANSWER_CHOICES.map(c => (
                    <label key={c.value} className="ops-radio">
                      <input type="radio" name="answers" value={c.value} defaultChecked={(bot.testAnswers ?? 'real') === c.value} />
                      {c.label}
                    </label>
                  ))}
                </fieldset>
                <p className="small">For the next job only. Each fakes only what comes back from Anthropic.</p>
                <button className="btn ghost" type="submit">Use for the next job</button>
              </form>
            </section>
          )}
          {notSame.length > 0 && (
            <section className="ops-section" aria-labelledby="ops-spot">
              <h2 className="eyebrow" id="ops-spot">SPOT CHECKS</h2>
              {notSame.map(l => (
                <p key={l.id} className="ops-row"><span>Not the same lifter · {l.name}</span></p>
              ))}
              <p className="small"><Link href="/referee/spot">Open spot checks</Link></p>
            </section>
          )}
          <section className="ops-section" aria-labelledby="ops-emails-h" id="ops-emails">
            <h2 className="eyebrow" id="ops-emails-h">EMAILS</h2>
            <div className="ops-row">
              <Link className="btn ghost" href={showing ? '/ops#ops-emails' : '/ops?show=emails#ops-emails'}>{showing ? 'Hide the emails' : 'Show each email'}</Link>
              <form method="post" action="/api/ops/test-emails">
                <button className="btn ghost" type="submit">Send each email to me</button>
              </form>
            </div>
            {q.test && TEST_NOTE[q.test] && <p className="small" role="status">{TEST_NOTE[q.test]}</p>}
            {showing && (
              <ol className="ops-emails" data-test="ops-emails">
                {sampleEmails().map(e => (
                  <li key={e.name} className="stack-8">
                    <p className="eyebrow">{e.name.toUpperCase()}</p>
                    <p className="strong">{e.subject}</p>
                    <p className="small">{e.body}</p>
                  </li>
                ))}
              </ol>
            )}
            {tests.length > 0 && (
              <ol data-test="ops-test-ids">
                {tests.map((t, i) => (
                  <li key={i} className="ops-row">
                    <span className="small">{at(t.createdAt.toISOString())} ET</span>
                    <span>{t.subject} · {t.status === 'sent' ? (t.providerId ?? 'sent') : t.status === 'no_key' ? 'not sent (no key)' : `failed: ${(t.error ?? '').slice(0, 60)}`}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
          <section className="ops-section" aria-labelledby="ops-money">
            <h2 className="eyebrow" id="ops-money">MONEY</h2>
            {refunds.length === 0 ? <p className="small">No refunds yet.</p> : (
              <ol>
                {refunds.map(r => <li key={r.refund_id} className="ops-row"><span>{refundRowWords(r)}</span></li>)}
              </ol>
            )}
          </section>
          <section className="ops-section ops-errors" aria-labelledby="ops-ERRORS">
            <h2 className="eyebrow" id="ops-ERRORS">ERRORS</h2>
            {mailLine && <p className="ops-row"><span>{mailLine}</span></p>}
            {remindersDropped > 0 && <p className="ops-row"><span>Reminders not sent today · <span className="num">{remindersDropped}</span></span></p>}
            {mailFailed > 0 && <p className="ops-row"><span>Emails that failed · <span className="num">{mailFailed}</span></span></p>}
            {refundsFailed > 0 && <p className="ops-row"><span>Refunds that failed · <span className="num">{refundsFailed}</span></span></p>}
            {clipsFailed > 0 && <p className="ops-row"><span>Clips that failed · <span className="num">{clipsFailed}</span></span></p>}
            {oldTotals.map(c => (
              <form key={c.attemptId} method="post" action="/api/ops/clip-remake" className="ops-row">
                <span>Old total on her clip · {c.name}</span>
                <input type="hidden" name="attempt" value={c.attemptId} />
                <button className="btn ghost" type="submit">Try again</button>
              </form>
            ))}
            <p className="ops-row"><span>Stuck bar tracks · <span className="num">{n.stuckTracks}</span></span></p>
            {n.errors.length === 0 ? <p className="small">No errors yet.</p> : (
              <ol>
                {n.errors.map((e, i) => (
                  <li key={i} className="ops-row">
                    <span className="small">{at(e.at)} ET</span>
                    <span>{e.text}{e.attemptId ? <span className="small"> · {e.attemptId.slice(0, 8)}</span> : null}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
