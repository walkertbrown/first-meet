// Meet night, live (plan 5.6): the part of the night, its words, the countdown and the ticker's lamps.
import { describe, expect, it } from 'vitest';
import { boardEmpty, countdown, liveEnds, liveIn, livePhase, liveWhen, meetEyebrow, noStreamYet, tickerLamps } from '@/lib/live-page';

const liveAt = new Date('2027-02-28T01:00:00Z'); // Saturday 8 pm Eastern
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
    expect(noStreamYet(liveAt)).toBe("Soo’s live starts at 8 pm Eastern (5 pm Pacific).");
    expect(liveWhen(new Date('2027-02-28T01:30:00Z'), week)).toBe('Saturday at 8:30 pm Eastern · 5:30 pm Pacific.');
  });
  // 5.6, approved Dec 2, 1:35 AM (LookieBot) and 1:40 AM (VibeSearch), built in phase 6's PR
  it('more than 6 days out it names the date (Eastern)', () => {
    expect(liveWhen(liveAt, new Date('2026-12-01T17:00:00Z'))).toBe('Saturday, February 27, at 8 pm Eastern · 5 pm Pacific.');
    expect(liveWhen(liveAt, new Date(liveAt.getTime() - 6 * 86_400_000))).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
  });
  it('outside Eastern and Pacific, her own time in brackets; in either coast, no bracket', () => {
    const week = new Date('2027-02-24T12:00:00Z');
    expect(liveWhen(liveAt, week, 'America/Chicago')).toBe('Saturday at 8 pm Eastern (7 pm your time).');
    expect(liveWhen(liveAt, week, 'Europe/London')).toBe('Saturday at 8 pm Eastern (1 am your time).');
    for (const z of ['America/New_York', 'America/Detroit', 'America/Los_Angeles']) expect(liveWhen(liveAt, week, z)).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
    expect(noStreamYet(liveAt, 'America/Denver')).toBe("Soo’s live starts at 8 pm Eastern (6 pm your time).");
    expect(noStreamYet(liveAt, 'America/Los_Angeles')).toBe("Soo’s live starts at 8 pm Eastern (5 pm Pacific).");
    expect(liveWhen(liveAt, week, 'Not/AZone')).toBe('Saturday at 8 pm Eastern · 5 pm Pacific.');
  });
  it('the empty board: the platform’s day, dated more than 6 days before it opens, her time, and "No totals yet." once open', () => {
    const opens = new Date('2027-02-26T11:00:00Z');
    expect(boardEmpty(opens, new Date('2027-02-24T12:00:00Z'))).toBe('No totals yet. The platform opens Friday at 6 am Eastern.');
    expect(boardEmpty(opens, new Date('2026-12-02T12:00:00Z'))).toBe('No totals yet. The platform opens Friday, February 26, at 6 am Eastern.');
    expect(boardEmpty(opens, new Date('2027-02-24T12:00:00Z'), 'America/Chicago')).toBe('No totals yet. The platform opens Friday at 6 am Eastern (5 am your time).');
    expect(boardEmpty(opens, new Date('2027-02-24T12:00:00Z'), 'America/Los_Angeles')).toBe('No totals yet. The platform opens Friday at 6 am Eastern.');
    expect(boardEmpty(opens, new Date('2027-02-26T12:00:00Z'))).toBe('No totals yet.');
    expect(boardEmpty(null)).toBe('No totals yet. The platform opens Friday at 6 am Eastern.');
  });
  it('the title: whole days more than 24 hours out, never "1 day", and the ticking clock inside 24 hours', () => {
    const D = 86_400_000;
    expect(liveIn(87.2 * D)).toEqual({ text: '88 days', ticking: false });
    expect(liveIn(D + 1000)).toEqual({ text: '2 days', ticking: false });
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
