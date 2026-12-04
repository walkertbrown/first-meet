// Me / Settings (plan 5.22) on the server: her card, her lifting, sound and motion, emails, who sees
// her meet videos, her corner link, "Delete my videos" (3.10: every object under her prefixes, keys
// blanked, lights and numbers kept) and "Cancel and delete my account" ("A lifter" on the board).
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '@/db';
import { attempts, judgedSets, lifters, sessions } from '@/db/schema';
import { newCornerToken } from '@/lib/demo';
import { BAR_WEIGHTS, HOME_WEIGHTS, placeInFlight } from '@/lib/join';
import { easternDay } from '@/lib/next-block';
import { blockWeek } from '@/lib/program';
import type { HomeWeight } from '@/db/schema';

import { ME_SETTINGS_WORDS } from '@/lib/settings-words';
export { ME_SETTINGS_WORDS, WEEK_ORDER, dayName } from '@/lib/settings-words';

type L = typeof lifters.$inferSelect;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v : '').trim().replace(/\s+/g, ' ').slice(0, max);

/** Weeks 1–7 (or before her block starts): she can still switch division. */
export function canSwitchDivision(l: Pick<L, 'blockStart'>, now = new Date()) {
  return !l.blockStart || blockWeek(l.blockStart, easternDay(now)) < 8;
}

export async function hasLoggedSets(db: Db, lifterId: string) {
  const [s] = await db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.lifterId, lifterId), isNotNull(sessions.startedAt))).limit(1);
  return !!s;
}

export type SettingsPatch = Partial<{
  card_name: string; say_it: string; hometown: string; why_line: string;
  division: string; units: string; bar_weight: number; home_weights: string[]; session_days: number[];
  sound: boolean; motion: string; theme: string; reminders: boolean; clip_visibility: string;
}>;
export type SettingsResult = { status: 200; lifter: L } | { status: 400 | 409; error: string; field?: string };

/** One save from /me: only the fields sent change; anything out of range is refused with the field it's about. */
export async function saveSettings(db: Db, l: L, p: SettingsPatch, now = new Date()): Promise<SettingsResult> {
  const set: Partial<typeof lifters.$inferInsert> = {};
  if ('card_name' in p) {
    const v = str(p.card_name, 40);
    if (v.length < 2) return { status: 400, error: 'Add the name you’d like on your card.', field: 'card_name' };
    set.cardName = v;
  }
  if ('say_it' in p) set.sayIt = str(p.say_it, 40);
  if ('hometown' in p) set.hometown = str(p.hometown, 40);
  if ('why_line' in p) set.whyLine = str(p.why_line, 90);
  const units = 'units' in p ? p.units : l.units;
  if (units !== 'lb' && units !== 'kg') return { status: 400, error: 'which units?', field: 'units' };
  if (units !== l.units) {
    if (await hasLoggedSets(db, l.id)) return { status: 409, error: ME_SETTINGS_WORDS.unitsLocked, field: 'units' };
    set.units = units;
    // her dumbbells are listed in her units: the ones that aren't on the new list go
    set.homeWeights = (l.homeWeights ?? []).filter(w => (HOME_WEIGHTS[units] as readonly number[]).includes(w.weight));
    // and the bar in the other units: 45 lb and 20 kg are the men's bar, 35 lb and 15 kg the women's
    if (l.barWeight != null) set.barWeight = ({ 45: 20, 35: 15, 20: 45, 15: 35 } as Record<number, number>)[l.barWeight] ?? (units === 'kg' ? 20 : 45);
  }
  const division = 'division' in p ? p.division : l.division;
  if (division !== 'barbell' && division !== 'home') return { status: 400, error: 'which division?', field: 'division' };
  if (division !== l.division) {
    if (!canSwitchDivision(l, now)) return { status: 409, error: 'Division can’t change from week 8.', field: 'division' };
    set.division = division;
    set.homeMeetWeights = null;
    if (division === 'barbell' && l.barWeight == null) set.barWeight = units === 'kg' ? 20 : 45;
  }
  if ('bar_weight' in p) {
    if (!(BAR_WEIGHTS as readonly number[]).includes(Number(p.bar_weight))) return { status: 400, error: 'which bar?', field: 'bar_weight' };
    set.barWeight = Number(p.bar_weight);
  }
  if ('home_weights' in p) {
    if (!Array.isArray(p.home_weights)) return { status: 400, error: 'which weights?', field: 'home_weights' };
    const list = HOME_WEIGHTS[units] as readonly number[];
    const seen = new Set<string>();
    const ws: HomeWeight[] = [];
    for (const v of p.home_weights) {
      const [w, kind] = String(v).split(':');
      if (!list.includes(Number(w)) || (kind !== 'pair' && kind !== 'bell')) return { status: 400, error: 'which weights?', field: 'home_weights' };
      if (!seen.has(`${w}:${kind}`)) { seen.add(`${w}:${kind}`); ws.push({ weight: Number(w), kind }); }
    }
    set.homeWeights = ws.sort((a, b) => a.weight - b.weight);
  }
  if ('session_days' in p) {
    const d = p.session_days;
    if (!Array.isArray(d) || d.length !== 3 || new Set(d).size !== 3 || !d.every(x => Number.isInteger(x) && x >= 0 && x <= 6))
      return { status: 400, error: 'Pick three days.', field: 'session_days' };
    set.sessionDays = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  }
  if ('sound' in p) { if (typeof p.sound !== 'boolean') return { status: 400, error: 'on or off?', field: 'sound' }; set.sound = p.sound; }
  if ('reminders' in p) { if (typeof p.reminders !== 'boolean') return { status: 400, error: 'on or off?', field: 'reminders' }; set.reminders = p.reminders; }
  if ('motion' in p) {
    if (p.motion !== 'system' && p.motion !== 'off' && p.motion !== 'on') return { status: 400, error: 'which motion?', field: 'motion' };
    set.motion = p.motion;
  }
  if ('theme' in p) {
    if (p.theme !== 'system' && p.theme !== 'day' && p.theme !== 'lights_down') return { status: 400, error: 'which theme?', field: 'theme' };
    set.theme = p.theme;
  }
  if ('clip_visibility' in p) {
    if (p.clip_visibility !== 'judges' && p.clip_visibility !== 'flight' && p.clip_visibility !== 'link') return { status: 400, error: 'who?', field: 'clip_visibility' };
    set.clipVisibility = p.clip_visibility;
  }
  if (!Object.keys(set).length) return { status: 200, lifter: l };
  const row = await db.transaction(async tx => {
    // a real lifter who switches division moves to that division's flight for her meet and block
    if (set.division && !l.isDemo && l.meetId && l.blockStart && l.flightId)
      set.flightId = await placeInFlight(tx as unknown as Db, l.meetId, set.division, l.blockStart);
    const [r] = await tx.update(lifters).set(set).where(eq(lifters.id, l.id)).returning();
    return r;
  });
  return { status: 200, lifter: row };
}

/** "Make a new link (the old one stops working)". */
export async function newCornerLink(db: Db, lifterId: string) {
  const token = newCornerToken();
  await db.update(lifters).set({ cornerToken: token }).where(eq(lifters.id, lifterId));
  return token;
}

/** What "Delete my videos" needs from storage: list under a prefix, and delete. */
export type VideoStore = { list(prefix: string): Promise<string[]>; remove(key: string): Promise<void> };

/** Her prefixes (3.10): `training/<lifter>/`, `meet/<meet>/<lifter>/` for each meet she lifted in, and each attempt's clip. */
export async function videoKeys(db: Db, store: VideoStore, lifterId: string) {
  const as = await db.select({ id: attempts.id, meetId: attempts.meetId, videoKey: attempts.videoKey, clipKey: attempts.clipKey })
    .from(attempts).where(eq(attempts.lifterId, lifterId));
  const js = await db.select({ clipKey: judgedSets.clipKey }).from(judgedSets).where(eq(judgedSets.lifterId, lifterId));
  const keys = new Set<string>();
  for (const k of await store.list(`training/${lifterId}/`)) keys.add(k);
  for (const m of new Set(as.map(a => a.meetId))) for (const k of await store.list(`meet/${m}/${lifterId}/`)) keys.add(k);
  for (const a of as) {
    for (const k of await store.list(`clips/${a.id}.`)) keys.add(k);
    if (a.videoKey) keys.add(a.videoKey);
    if (a.clipKey) keys.add(a.clipKey);
  }
  for (const j of js) if (j.clipKey) keys.add(j.clipKey);
  return [...keys];
}

/** "Delete my videos": every object under her prefixes, at once; the keys are blanked; lights and numbers stay. */
export async function deleteVideos(db: Db, store: VideoStore, lifterId: string) {
  const keys = await videoKeys(db, store, lifterId);
  for (let i = 0; i < keys.length; i += 8) await Promise.all(keys.slice(i, i + 8).map(k => store.remove(k)));
  await db.update(attempts).set({ videoKey: null, clipKey: null, clipStatus: null, clipSharedAt: null }).where(eq(attempts.lifterId, lifterId));
  await db.update(judgedSets).set({ clipKey: null, clipOfferedAt: null }).where(eq(judgedSets.lifterId, lifterId));
  return keys.length;
}

/**
 * "Delete my account": her videos go, her card's words go, her links stop working, and she can't sign
 * in. Her lights and numbers stay, so the board keeps its places and shows her as "A lifter".
 */
export async function deleteAccount(db: Db, store: VideoStore, lifterId: string, now = new Date()) {
  const n = await deleteVideos(db, store, lifterId);
  await db.update(lifters).set({
    deletedAt: now, cardName: 'A lifter', sayIt: '', hometown: '', whyLine: '', birthYear: null,
    email: null, joinEmail: null, cornerToken: null, cardToken: null, reminders: false,
    readinessAnswers: null,
  }).where(eq(lifters.id, lifterId));
  return n;
}

