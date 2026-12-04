// What the join pages read from the request: the join cookie and her unpaid row.
import { cookies } from 'next/headers';
import { db, hasDb } from '@/db';
import { decodeJoin, JOIN_COOKIE, pendingRow, stepFor } from '@/lib/join';

export async function joinState() {
  return decodeJoin((await cookies()).get(JOIN_COOKIE)?.value);
}

/** The cookie, her row, and the step she belongs on. */
export async function joinPlace() {
  const s = await joinState();
  const row = hasDb() ? await pendingRow(db(), s) : null;
  return { s, row, step: stepFor(s, row) };
}

const ORDER = ['/join', '/join/about', '/join/ready', '/join/rules', '/join/pay'] as const;
/** A step she hasn't reached yet sends her back to the one she's on. */
export const ahead = (page: (typeof ORDER)[number], step: (typeof ORDER)[number]) => ORDER.indexOf(page) > ORDER.indexOf(step);
