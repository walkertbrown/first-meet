import '../platform.css';
import '../meet.css';
import { db } from '@/db';
import { hostMeet } from '@/lib/host-data';
import { LivePage } from './live-page';
import { NoMeetLive } from './no-meet';

// /live (plan 5.6): this season's meet night.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Meet night' };

export default async function Page() {
  const meet = await hostMeet(db());
  if (!meet) return <NoMeetLive />;
  return <LivePage meet={meet} />;
}
