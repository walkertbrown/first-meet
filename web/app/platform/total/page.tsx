import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { eq } from 'drizzle-orm';
import { db, hasDb } from '@/db';
import { lifters, meets } from '@/db/schema';
import { DemoStrip } from '@/components/demo-strip';
import { TotalCheers } from '@/components/cheer-banner';
import { SooReadouts } from '@/components/soo-readout';
import { ArrowUpRight } from '@phosphor-icons/react/dist/ssr';
import { cornerBlock, herCheers } from '@/lib/cheers';
import { LiveRefresh } from '@/components/live-refresh';
import { currentViewer } from '@/lib/roles';
import { totalFor } from '@/lib/meet-flow';
import { LIFTS, type MeetAttempt, type Units } from '@/lib/meet';
import { clipDeadline, meetClosed, pastDeadline } from '@/lib/meet-window';
import { judgingClipBody, lateLine } from '@/lib/stage/meet-words';
import { judgingState } from '@/lib/attempt-state';
import { WindowText } from '@/components/window-words';
import { SeenBombed, TotalFigures } from '@/components/total-figures';
import { ResumeSending } from '@/components/resume-sending';
import { bombedWords, formatTotal, homeSum, totalLifts, totalWords, unitLine, waitingBody } from '@/lib/total-view';
import '../../try.css';
import '../../platform.css';
import { botOn } from '@/lib/referee/words';
import { spotChangedLine } from '@/lib/referee/spot';
import { bestLiftFor } from '@/lib/card/best-lift-data';
import { playLength } from '@/lib/card/best-lift';
import { BestLiftClip } from '@/components/best-lift-clip';

// "You totaled" (plan 5.28): after her ninth attempt has lights or is a close call waiting.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Your total', robots: { index: false } };

export default async function TotalPage() {
  if (!hasDb()) redirect('/demo');
  const v = await currentViewer(db());
  if (!v) redirect('/demo');
  const [l] = await db().select().from(lifters).where(eq(lifters.id, v.id));
  if (!l?.meetId) redirect(v.isDemo ? '/demo' : '/');
  const [m] = await db().select().from(meets).where(eq(meets.id, l.meetId));
  const now = new Date();
  const t = await totalFor(db(), l, undefined, now);
  // still lifting, or the platform closed with nothing lifted (5.24's closed page)
  if (t.kind === 'lifting' || t.kind === 'none') redirect('/platform');
  // after the close, until the clip deadline, a late clip can still land (3.8): keep listening
  const closed = !!m && meetClosed(m, now);
  const lateCanLand = closed && !pastDeadline(m, now);
  const storeKey = `${l.id}:${l.meetId}`;
  const division = l.division;
  const units = l.units as Units;
  const strip = l.isDemo ? <DemoStrip /> : null;
  // "YOUR CORNER", the last block before the buttons in every state (5.28, look 5.10)
  const corner = <TotalCheers initial={cornerBlock(await herCheers(db(), l.id, l.meetId))} />;
  // a clip still on this phone keeps sending from here (item 85); no attempt screen is sending it
  const page = (body: React.ReactNode) => <>{strip}<ResumeSending /><div className="try-page meet-page"><main className="try-col meet-col total-page">{body}</main></div></>;

  if (t.kind === 'waiting') {
    return page(<>
      <LiveRefresh />
      <h1 className="page-title">Your total is almost in.</h1>
      <p className="body">{waitingBody(t.on, division, botOn())}</p>
      <p className="so-far"><span className="weight-m num">{formatTotal(t.soFar)}<span className="unit">{units}</span></span> <span className="small">so far</span></p>
      {corner}
    </>);
  }

  if (t.kind === 'waiting_clip') {
    const deadline = clipDeadline(m)!.toISOString();
    const still = t.on.status === 'recording' || t.on.status === 'uploading';
    const j = !still && t.on.id ? await judgingState(db(), t.on.id).catch(() => null) : null;
    return page(<>
      <LiveRefresh />
      <h1 className="page-title">Your total is almost in.</h1>
      <p className="body">{still
        ? <WindowText say={{ kind: 'waiting', lift: t.on.lift, number: t.on.number, division, deadline }} />
        : judgingClipBody(t.on, division, j?.minutes ?? null, j?.state === 'paused')}</p>
      <p className="so-far"><span className="weight-m num">{formatTotal(t.soFar)}<span className="unit">{units}</span></span> <span className="small">so far</span></p>
      {corner}
    </>);
  }

  // 3.4d step 8: a spot-check red that changed her total says so (item 105)
  const spot = await spotChangedLine(db(), l).catch(() => null);

  if (t.kind === 'bombed') {
    const w = bombedWords(t.lift, division, l.isDemo);
    // her best good lift's clip (item 101), under the free-meet line; with no good attempt, none of it shows
    const best = await bestLiftFor(db(), l, now);
    return page(<>
      {lateCanLand && <LiveRefresh />}
      <SeenBombed storeKey={storeKey} />
      <h1 className="page-title">You finished your first meet.</h1>
      <p className="body-l">{w.body}</p>
      {spot && <p className="small">{spot}</p>}
      <p className="body">{w.free}</p>
      {best && <BestLiftClip ready={best.ready} failed={best.failed} length={playLength(best.lengthMs)} label={best.view.label} />}
      {corner}
      <div className="try-actions">
        <Link className="btn" href={w.primary.href}>{w.primary.label}</Link>
        <Link className="btn ghost" href={w.ghost.href}>{w.ghost.label}</Link>
      </div>
    </>);
  }

  const w = totalWords(l.isDemo);
  const lifts = totalLifts(t.best, division);
  const value = formatTotal(t.value);
  const late = closed ? lateLift(t.best, m.closesAt!) : null;
  return page(<>
    {lateCanLand && <LiveRefresh />}
    {/* the meet's name, as on the nine attempts page: "WINTER 2027", the demo "DEMO MEET" (5.28, item 91) */}
    <span className="eyebrow">{m?.name ?? 'Winter 2027'}</span>
    <TotalFigures storeKey={storeKey} value={t.value} valueText={value} unitLine={unitLine(units, division)}
      nineForNine={t.nineForNine} lifts={lifts} title={`You totaled, ${l.cardName}.`}
      late={late ? { lift: late.lift, line: lateLine(late, division) } : null} />
    {division === 'home' && <p className="small total-sum">{homeSum(t.best)}</p>}
    {spot && <p className="small">{spot}</p>}
    <p className="body-l">{w.body}</p>
    {corner}
    <div className="try-actions">
      <Link className="btn" href={w.primary.href}>{w.primary.label}</Link>
      <Link className="btn ghost" href={w.ghost.href}>{w.ghost.label}</Link>
    </div>
    {/* 5.28, from phase 5: her name tops /host/sample's Read list, and this tab shows the read-out sheet */}
    {l.isDemo && <p className="body host-sample-link"><a className="link new-tab-link" href="/host/sample" target="_blank" rel="noopener" aria-label="Read your own name on the host desk, opens in a new tab">Read your own name on the host <span className="new-tab-end">desk<ArrowUpRight weight="bold" size={24} aria-hidden="true" /></span></a></p>}
    {l.isDemo && <SooReadouts />}
  </>);
}

/** The lift in her total whose clip landed after the close, the latest if more than one (3.8). */
function lateLift(best: Record<string, MeetAttempt>, closesAt: Date): MeetAttempt | null {
  return LIFTS.map(l => best[l]).filter(a => a.uploadedAt && a.uploadedAt > closesAt)
    .sort((a, b) => b.uploadedAt!.getTime() - a.uploadedAt!.getTime())[0] ?? null;
}
