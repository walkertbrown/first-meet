// The session reminder's unsubscribe link (phase 8, RFC 8058; The Playner, Dec 4): signed with
// SESSION_SECRET, good for a year (a block runs 12 weeks; The Playner, Dec 4). Only a POST turns reminders off; a GET shows a page with the button.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db';
import { lifters } from '@/db/schema';
import { siteUrlOr } from '@/lib/site-url';

const DAY_MS = 86_400_000;
const appUrl = (env: NodeJS.ProcessEnv) => siteUrlOr(() => 'http://localhost:3100', env);

export const UNSUBSCRIBE_WORDS = {
  title: 'Session reminders',
  button: 'Turn off session reminders',
  done: 'Session reminders are off. Turn them back on in Settings.',
};

/** A session reminder's link lasts a year (piece 20; 60 days ran out inside one 12-week block). */
export const UNSUB_DAYS = 365;
const sign = (id: string, t: number, secret: string) => createHmac('sha256', secret).update(`unsubscribe.${t}.${id}`).digest('hex');

export function unsubscribeLink(lifterId: string, env = process.env, now = Date.now()): string | null {
  const secret = env.SESSION_SECRET;
  if (!secret) return null;
  const t = Math.floor(now / 1000);
  return `${appUrl(env)}/api/unsubscribe?l=${lifterId}&t=${t}&s=${sign(lifterId, t, secret)}`;
}

/** The lifter a link names, when its signature is right and it hasn't expired; else null. */
export function unsubscribeLifter(l: string | null, t: string | null, s: string | null, env = process.env, now = Date.now()): string | null {
  const secret = env.SESSION_SECRET;
  if (!secret || !l || !t || !s) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(l) || !/^\d{9,11}$/.test(t) || !/^[0-9a-f]{64}$/.test(s)) return null;
  const at = Number(t) * 1000;
  if (at > now + 60_000 || now - at > UNSUB_DAYS * DAY_MS) return null;
  const want = Buffer.from(sign(l, Number(t), secret), 'hex');
  return timingSafeEqual(want, Buffer.from(s, 'hex')) ? l : null;
}

/** POST only: reminders off. True when it changed something. */
export async function turnOffReminders(db: Db, lifterId: string): Promise<boolean> {
  const r = await db.update(lifters).set({ reminders: false }).where(and(eq(lifters.id, lifterId), eq(lifters.reminders, true))).returning({ id: lifters.id });
  return r.length > 0;
}

/** The headers a session reminder goes with. */
export function unsubscribeHeaders(lifterId: string, env = process.env, now = Date.now()): Record<string, string> | undefined {
  const link = unsubscribeLink(lifterId, env, now);
  return link ? { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined;
}

