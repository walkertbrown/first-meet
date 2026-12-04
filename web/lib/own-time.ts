// Her own time beside Eastern, as /live (5.6) and /platform (5.24) write it (ruled Dec 2, 9:35, 9:40 and 9:45 AM):
// the bracket never breaks across a line (look 8), and 00:00 names the night it ends, "midnight Friday night",
// since "12 am" and "midnight Saturday" are both misread by a day.

/** Joins a phrase with no-break spaces so it never breaks across a line ("88 days", "February 27", "(7 pm your time)"). */
export const keep = (s: string) => s.replace(/ /g, ' ');

/** 00:00 as the night it ends: "midnight Friday night" for 00:00 on Saturday, in `zone` (the phone's own when left out). */
export const nightBefore = (at: Date, zone?: string) =>
  `midnight ${new Date(at.getTime() - 60_000).toLocaleDateString('en-US', { weekday: 'long', ...(zone ? { timeZone: zone } : {}) })} night`;

/** Her time with 00:00 as the night it ends: "12 am", "Saturday 12 am" and "Saturday, 12 am" all turn; "12:30 am" stays. */
export const midnight = (s: string, at: Date, zone?: string) =>
  s.replace(/[  ]/g, ' ').replace(/(?:\b\w+day,? )?\b12(:00)? am\b/, nightBefore(at, zone));

export const EASTERN = 'America/New_York', PACIFIC = 'America/Los_Angeles';
export const DAY = 86_400_000;

/** A time of day in `zone`, as the meet writes it: "8 pm", "8:30 pm", "12 am". */
export const clock = (d: Date, zone: string) => {
  const s = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).toLowerCase().replace(/[\u202f\u00a0]/g, ' ');
  return s.replace(':00 ', ' ');
};

/**
 * A midnight bracket: kept on one line, but wider than the column it may break once, between "night" and
 * "your time)", so a midweek meet's "(midnight Wednesday night your time)." never pushes 320 px sideways (5.6, 9:42 AM).
 */
const nightBracket = (night: string) => `${keep(`(${night}`)} ${keep('your time)')}`;

/**
 * Her own time in brackets, kept on one line (look 8): "(7 pm your time)"; when her day isn't the Eastern day it
 * names hers, "(1 am Sunday your time)"; 00:00 names the night it ends, "(midnight Friday night your time)"
 * (5.6, ruled Dec 2, 9:35, 9:40 and 9:45 AM).
 */
export function yourTime(at: Date, zone: string): string {
  const day = (z: string) => at.toLocaleDateString('en-US', { weekday: 'long', timeZone: z });
  const mine = clock(at, zone);
  if (mine === '12 am') return nightBracket(nightBefore(at, zone));
  return keep(`(${mine}${day(zone) === day(EASTERN) ? '' : ` ${day(zone)}`} your time)`);
}

/**
 * The widest brackets this line can get, kept as hidden room so the swap never moves the page. The nights are the
 * line's own Eastern day plus or minus one (5.6): a Friday line holds Thursday, Friday and Saturday night, never a
 * fixed "Wednesday", which left an empty line under Friday's board line at 320 px (NerdCider and LookieBot, adfc1b0).
 */
export function yourTimeRooms(at: Date): string[] {
  const day = (o: number) => new Date(at.getTime() + o * DAY).toLocaleDateString('en-US', { weekday: 'long', timeZone: EASTERN });
  return [...[-1, 0, 1].map(o => nightBracket(`midnight ${day(o)} night`)), ...[-1, 1].map(o => keep(`(12:45 am ${day(o)} your time)`))];
}

/**
 * A midnight bracket with the punctuation after it, split out so the page can set it as one inline-block
 * (max-width 100%): it drops to a line of its own whole when it fits there, and takes its one break before
 * "your time)" only when it's wider than the line (look 8; LookieBot's check of adfc1b0). Null when there's none.
 */
export function splitNight(s: string): [string, string, string] | null {
  const m = /\(midnight[^()]*\)[.,;:]?/.exec(s);
  return m ? [s.slice(0, m.index), m[0], s.slice(m.index + m[0].length)] : null;
}
