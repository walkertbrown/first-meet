// Meet night, live (plan 5.6): the part of the night, its words, the countdown and the ticker's lamps.
import { describe, expect, it } from 'vitest';
import { boardEmpty, countdown, liveEnds, liveIn, livePhase, liveWhen, meetEyebrow, noStreamYet, tickerLamps, yourTime, yourTimeRooms } from '@/lib/live-page';
import { splitNight } from '@/lib/own-time';

/** An expected line with its no-break spaces written as `_` (look 8: these phrases never break across a line). */
const nb = (s: string) => s.replace(/_/g, '\u00a0');

const liveAt = new Date('2027-02-28T01:00:00Z'); // Saturday 8 pm Eastern
/** A made-up Thursday meet, 8 pm Eastern on Thursday, March 4, 2027 (5.6, 9:42 AM: a midweek meet's room). */
const THURSDAY_MEET = new Date('2027-03-05T01:00:00Z');
const m = { liveAt, streamStartedAt: null, liveMinutes: 60 };

describe('the part of the night', () => {
  it('is before until live_at, live for the live length, then after', () => {
    expect(livePhase(m, new Date('2027-02-28T00:59:59Z'))).toBe('before');
    expect(livePhase(m, liveAt)).toBe('live');
    expect(livePhase(m, new Date('2027-02-28T01:59:59Z'))).toBe('live');
    expect(livePhase(m, new Date('2027-02-28T02:00:00Z'))).toBe('after');
  });
  it('runs from when Soo went live, early or late', () => {
    const late = { ...m, streamStartedAt: new Date('2027-02-28T01:10:00Z') };
    expect(liveEnds(late)).toEqual(new Date('2027-02-28T02:10:00Z'));
    expect(livePhase(late, new Date('2027-02-28T02:05:00Z'))).toBe('live');
    const early = { ...m, streamStartedAt: new Date('2027-02-28T00:55:00Z') };
    expect(livePhase(early, new Date('2027-02-28T00:56:00Z'))).toBe('live');
  });
  it('with no live_at it stays before', () => {
    expect(livePhase({ ...m, liveAt: null }, new Date('2030-01-01'))).toBe('before');
  });
});

describe('the words', () => {
  it('says the day and both coasts', () => {
    const week = new Date('2027-02-24T12:00:00Z');
    expect(liveWhen(liveAt, week)).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
    expect(noStreamYet(liveAt)).toBe(nb('Soo’s live starts at 8 pm Eastern (5_pm_Pacific).'));
    expect(liveWhen(new Date('2027-02-28T01:30:00Z'), week)).toBe('Saturday at 8:30 pm Eastern · 5:30 pm Pacific.');
  });
  // 5.6, approved Dec 2, 1:35 AM (LookieBot) and 1:40 AM (VibeSearch), built in phase 6's PR
  it('more than 6 days out it names the date (Eastern)', () => {
    expect(liveWhen(liveAt, new Date('2026-12-01T17:00:00Z'))).toBe(nb('Saturday, February_27, at 8 pm Eastern · 5 pm Pacific.'));
    expect(liveWhen(liveAt, new Date(liveAt.getTime() - 6 * 86_400_000))).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
  });
  it('outside Eastern and Pacific, her own time in brackets; in either coast, no bracket', () => {
    const week = new Date('2027-02-24T12:00:00Z');
    expect(liveWhen(liveAt, week, 'America/Chicago')).toBe(nb('Saturday at 8 pm Eastern (7_pm_your_time).'));
    expect(liveWhen(liveAt, week, 'Europe/London')).toBe(nb('Saturday at 8 pm Eastern (1_am_Sunday_your_time).'));
    for (const z of ['America/New_York', 'America/Detroit', 'America/Los_Angeles']) expect(liveWhen(liveAt, week, z)).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
    expect(noStreamYet(liveAt, 'America/Denver')).toBe(nb('Soo’s live starts at 8 pm Eastern (6_pm_your_time).'));
    expect(noStreamYet(liveAt, 'America/Los_Angeles')).toBe(nb('Soo’s live starts at 8 pm Eastern (5_pm_Pacific).'));
    expect(liveWhen(liveAt, week, 'Not/AZone')).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
  });
  // 5.6, "Her own time" (NerdCider's note on 094e84c; ruled Dec 2, 9:35, 9:40, 9:42 and 9:45 AM): when her day isn't the
  // Eastern day the bracket names hers; 00:00 names the night it ends, and may break once, before "your time)".
  it.each([
    ['Europe/London', '(1_am_Sunday_your_time)', '(11_am_your_time)'],
    ['Asia/Tokyo', '(10_am_Sunday_your_time)', '(8_pm_your_time)'],
    ['Pacific/Auckland', '(2_pm_Sunday_your_time)', '(midnight_Friday_night your_time)'],
    ['Pacific/Kiritimati', '(3_pm_Sunday_your_time)', '(1_am_Saturday_your_time)'],
    ['Pacific/Honolulu', '(3_pm_your_time)', '(1_am_your_time)'],
    ['Pacific/Pago_Pago', '(2_pm_your_time)', '(midnight_Thursday_night your_time)'],
    ['Atlantic/Azores', '(midnight_Saturday_night your_time)', '(10_am_your_time)'],
    ['Atlantic/Cape_Verde', '(midnight_Saturday_night your_time)', '(10_am_your_time)'],
    ['America/Chicago', '(7_pm_your_time)', '(5_am_your_time)'],
  ])('in %s: the meet is %s, the platform opens %s', (zone, meet, board) => {
    const opens = new Date('2027-02-26T11:00:00Z'), week = new Date('2027-02-24T12:00:00Z');
    expect(yourTime(liveAt, zone)).toBe(nb(meet));
    expect(yourTime(opens, zone)).toBe(nb(board));
    expect(liveWhen(liveAt, week, zone)).toBe(nb(`Saturday at 8 pm Eastern ${meet}.`));
    expect(boardEmpty(opens, week, zone)).toBe(nb(`No totals yet. The platform opens Friday at 6 am Eastern ${board}.`));
  });
  it('Kolkata and Denver: Sunday for one, no weekday for the other', () => {
    expect(yourTime(liveAt, 'Asia/Kolkata')).toBe(nb('(6:30_am_Sunday_your_time)'));
    expect(yourTime(liveAt, 'America/Denver')).toBe(nb('(6_pm_your_time)'));
  });
  it('the hidden room is sized from the line’s own day plus or minus one, not a fixed Wednesday (5.6)', () => {
    expect(yourTimeRooms(liveAt)).toEqual([
      nb('(midnight_Friday_night your_time)'), nb('(midnight_Saturday_night your_time)'), nb('(midnight_Sunday_night your_time)'),
      nb('(12:45_am_Friday_your_time)'), nb('(12:45_am_Sunday_your_time)'),
    ]);
    // Friday's board line: Thursday, Friday or Saturday night, never Wednesday (NerdCider's note on adfc1b0)
    const opens = new Date('2027-02-26T11:00:00Z');
    expect(yourTimeRooms(opens).slice(0, 3)).toEqual([
      nb('(midnight_Thursday_night your_time)'), nb('(midnight_Friday_night your_time)'), nb('(midnight_Saturday_night your_time)'),
    ]);
    expect(yourTimeRooms(opens).join()).not.toMatch(/Wednesday/);
    // a made-up Thursday meet: its widest room, "midnight Wednesday night", keeps its one break (e2e: no sideways scroll at 320)
    expect(yourTimeRooms(THURSDAY_MEET)).toContain(nb('(midnight_Wednesday_night your_time)'));
  });
  it('the empty board: the platform’s day, dated more than 6 days before it opens, her time, and "No totals yet." once open', () => {
    const opens = new Date('2027-02-26T11:00:00Z');
    expect(boardEmpty(opens, new Date('2027-02-24T12:00:00Z'))).toBe('No totals yet. The platform opens Friday at 6 am Eastern.');
    expect(boardEmpty(opens, new Date('2026-12-02T12:00:00Z'))).toBe(nb('No totals yet. The platform opens Friday, February_26, at 6 am Eastern.'));
    expect(boardEmpty(opens, new Date('2027-02-24T12:00:00Z'), 'America/Chicago')).toBe(nb('No totals yet. The platform opens Friday at 6 am Eastern (5_am_your_time).'));
    expect(boardEmpty(opens, new Date('2027-02-24T12:00:00Z'), 'America/Los_Angeles')).toBe('No totals yet. The platform opens Friday at 6 am Eastern.');
    expect(boardEmpty(opens, new Date('2027-02-26T12:00:00Z'))).toBe('No totals yet.');
    expect(boardEmpty(null)).toBe('No totals yet. The platform opens Friday at 6 am Eastern.');
  });
  it('the title: whole days more than 24 hours out, never "1 day", and the ticking clock inside 24 hours', () => {
    const D = 86_400_000;
    expect(liveIn(87.2 * D)).toEqual({ text: nb('88_days'), ticking: false });
    expect(liveIn(D + 1000)).toEqual({ text: nb('2_days'), ticking: false });
    expect(liveIn(D)).toEqual({ text: '24:00:00', ticking: true });
    expect(liveIn(3 * 3600_000 + 5000)).toEqual({ text: '3:00:05', ticking: true });
  });
  it('the eyebrow and the countdown', () => {
    expect(meetEyebrow('Winter 2027')).toBe('MEET NIGHT · WINTER 2027');
    expect(countdown(((26 * 60 + 5) * 60 + 9) * 1000 + 999)).toBe('26:05:09');
    expect(countdown(-5000)).toBe('0:00:00');
  });
});

describe("the ticker’s lamps", () => {
  it("the referee’s three lights, or three pulsing on a close call", () => {
    expect(tickerLamps({ call: 'white', status: 'judged', lights: ['white', 'red', 'white'] })).toEqual(['white', 'red', 'white']);
    expect(tickerLamps({ call: 'close', status: 'close_call', lights: null })).toEqual(['pulse', 'pulse', 'pulse']);
    expect(tickerLamps({ call: 'red', status: 'judged', lights: null })).toEqual(['red', 'red', 'red']);
  });
});

describe('splitNight (look 8, LookieBot on adfc1b0)', () => {
  it('splits out a midnight bracket with the "." after it, and nothing else', () => {
    const line = `Saturday, February\u00a027, at 8 pm Eastern ${yourTime(new Date('2027-02-28T01:00:00Z'), 'Atlantic/Azores')}.`;
    expect(splitNight(line)).toEqual(['Saturday, February\u00a027, at 8 pm Eastern ', nb('(midnight_Saturday_night your_time).'), '']);
    expect(splitNight(`Today at 8 pm Eastern ${nb('(7_pm_your_time)')}.`)).toBeNull();
  });
});

