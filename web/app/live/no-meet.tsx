// /live with no `real` meet at all (plan 5.6, approved Dec 1): the Lights-down page with its header and
// footer, and a way back. With the seeded rows (3.2) it shouldn't show, but it isn't a dead end if it does.
import Link from 'next/link';
import '../try.css';
import { Footer, Wordmark } from '@/components/chrome';
import { LightsDown } from '@/components/lights-down';

export function NoMeetLive() {
  return (
    <div className="wrap page live-page">
      <LightsDown always />
      <header className="topbar"><Wordmark /></header>
      <main className="live-column">
        <span className="eyebrow">MEET NIGHT</span>
        <h1 className="page-title">The next meet night isn&apos;t set yet.</h1>
        <div className="try-actions"><Link className="btn" href="/">Back to First Meet</Link></div>
      </main>
      <Footer />
    </div>
  );
}
