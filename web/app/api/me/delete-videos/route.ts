// POST /api/me/delete-videos: "Delete my videos" (plan 5.22, 3.10). Every object under her prefixes
// in R2 now, and the keys blanked. Her lights and numbers stay.
// A demo lifter's sample lifts are copies under her own prefix, so they go too.
import { db, hasDb } from '@/db';
import { r2 } from '@/lib/r2';
import { deleteVideos } from '@/lib/settings';
import { trainingLifter } from '@/lib/training-http';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: 'First Meet is having a moment' }, { status: 503 });
  const l = await trainingLifter(req);
  if (!l) return Response.json({ error: 'sign in first' }, { status: 401 });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'json, please' }, { status: 415 });
  try {
    const n = await deleteVideos(db(), r2(), l.id);
    return Response.json({ deleted: n });
  } catch (e) {
    console.error('delete videos failed', (e as Error).message);
    return Response.json({ error: 'That didn’t work. Try again in a minute.' }, { status: 502 });
  }
}
