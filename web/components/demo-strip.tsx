// The demo strip (plan 5.36, look 5.14a): on every demo screen. "Leave the demo" ends the demo
// session (a form post, so it works before the page's script loads).
// On /demo itself, before she has joined, there's no demo session to end: it's a link home.
import Link from 'next/link';
import '@/app/demo.css';

export function DemoStrip({ joined = true }: { joined?: boolean }) {
  return (
    <div className="demo-strip">
      {/* CT-ITEM-124 (plan 5.36): the short words show when the full line wouldn't fit; screen readers hear the
          plan's sentence, not the caps and the dot (the Playner, Dec 4) */}
      <span className="eyebrow"><span className="demo-strip-long" aria-hidden="true">DEMO MEET · NOTHING HERE COUNTS</span><span className="demo-strip-short" aria-hidden="true">DEMO · NOTHING COUNTS</span><span className="sr">Demo meet. Nothing here counts.</span></span>
      {joined
        ? <form method="post" action="/api/demo/leave"><button type="submit">Leave the demo</button></form>
        : <Link href="/">Leave the demo</Link>}
    </div>
  );
}
