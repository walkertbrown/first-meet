import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Footer, Wordmark } from '@/components/chrome';
import { RefereeCall } from '@/components/referee-call';
import { db } from '@/db';
import { requireRole } from '@/lib/guard';
import { hasR2, r2 } from '@/lib/r2';
import { nextCloseCall } from '@/lib/referee';
import { closeCallView } from '@/lib/referee-view';
import { BotBoard } from '@/components/bot-board';
import { botSide } from '@/lib/referee/bot-view';
import { botOn } from '@/lib/referee/words';
import { meets, type Light } from '@/db/schema';
import { eq } from 'drizzle-orm';

// One close call (plan 5.33, look 5.13). Referees only; the lifter's name is never shown.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Close call', robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const v = await requireRole('referee');
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = await closeCallView(db(), hasR2() ? r2() : null, id);
  if (!c || c.meetKind === 'demo') notFound();
  const a = c.attempt;
  const askedByMe = c.secondOpinion?.refereeId === v.id;
  // From item 88 (5.33): the bot's lamps and notes above the toggles. Once it decided, the
  // toggles start at the lights, "Change the lights", and read only after the board is final.
  const bot = botOn() ? await botSide(db(), a.id) : null;
  const m = (a.measures ?? {}) as Record<string, unknown>;
  // B (3.4d step 11 item 9): a close call let through with three whites. A person can still change
  // its lights before the board is final, as the bot's; nobody has to.
  const letThrough = !bot && a.status === 'judged' && m.no_referee === true;
  const final = letThrough ? (await db().select({ status: meets.status }).from(meets).where(eq(meets.id, a.meetId)))[0]?.status === 'final' : false;
  const decided = bot?.side?.state === 'decided' || letThrough;

  if (!decided && (a.status !== 'close_call' || askedByMe)) {
    const next = await nextCloseCall(db(), v.id);
    return (
      <Desk>
        <h1 className="page-title">{c.title}</h1>
        <div className="ref-done" role="status">
          <p className="sheet-title">{askedByMe ? 'Sent to another referee. Next close call?' : 'Another referee has already decided this one. Next close call?'}</p>
          <Link className="btn" href={next ? `/referee/${next}` : '/referee'}>Next</Link>
        </div>
      </Desk>
    );
  }

  return (
    <Desk>
      <p className="small"><Link href="/referee">{bot ? 'Referee bot' : 'Close calls'}</Link></p>
      <h1 className="page-title">{c.title}</h1>
      <p className="small">{[c.ageGroup ? `Age group ${c.ageGroup}` : null, c.why].filter(Boolean).join(' · ')}</p>
      {c.secondOpinion && !bot && (
        <div className="ref-second">
          <p className="small">Another referee asked for a second look.</p>
          {c.secondOpinion.note && <p className="small">“{c.secondOpinion.note}”</p>}
        </div>
      )}
      <RefereeCall
        saveUrl={`/api/referee/${a.id}`}
        askUrl={c.secondOpinion || bot ? null : `/api/referee/${a.id}`}
        lift={a.lift}
        division={c.division}
        videoUrl={c.videoUrl}
        track={c.track}
        bar={c.bar}
        judgedFrameMs={a.judgedFrameMs}
        repLights={a.repLights}
        repsDeclared={a.repsDeclared}
        measured={c.measured}
        board={bot?.side ? <BotBoard attemptId={a.id} side={bot.side} /> : undefined}
        bot={decided ? {
          lights: (a.lights ?? ['white', 'white', 'white']) as Light[],
          reasons: Array.isArray(m.light_reasons) ? (m.light_reasons as (string | null)[]) : [null, null, null],
          rep: typeof m.red_rep === 'number' ? m.red_rep : null,
          readOnly: bot ? bot.final : final,
        } : undefined}
      />
    </Desk>
  );
}

function Desk({ children }: { children: React.ReactNode }) {
  return (
    <div className="wrap page desk">
      <header className="topbar"><Wordmark /></header>
      <main className="ref-main">{children}</main>
      <Footer />
    </div>
  );
}
