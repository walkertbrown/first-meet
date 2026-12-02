// /healthz (plan 2.4): 200 or 503 with which part failed, and the commit.
import { describe, expect, it } from 'vitest';
import { cachedFor, checkHealth, withJudgeCommit } from '../../web/lib/health';

describe('the health check', () => {
  it('is ok when every part is, with the short commit', async () => {
    expect(await checkHealth({ web: async () => {} }, 'abcdef1234567890')).toEqual({ ok: true, commit: 'abcdef1', parts: { web: 'ok' } });
  });
  it('names the part that failed', async () => {
    const h = await checkHealth({ web: async () => {}, db: async () => { throw new Error('connection refused'); } }, 'abcdef1');
    expect(h.ok).toBe(false);
    expect(h.parts).toEqual({ web: 'ok', db: 'connection refused' });
  });
  it('counts a part that hangs as failed', async () => {
    const h = await checkHealth({ r2: () => new Promise(() => {}) }, 'abcdef1', 20);
    expect(h).toMatchObject({ ok: false, parts: { r2: 'timed out' } });
  });
  it('keeps the Workflow API answer for 60 s, up or down, then asks again (2.4)', async () => {
    let t = 0, calls = 0, down = false;
    const check = cachedFor(60_000, async () => { calls++; if (down) throw new Error('Workflow API 503'); }, () => t);
    await check(); await check();
    expect(calls).toBe(1);
    t = 59_999; down = true;
    await expect(check()).resolves.toBeUndefined();
    expect(calls).toBe(1);
    t = 60_000;
    await expect(check()).rejects.toThrow('Workflow API 503');
    expect(calls).toBe(2);
    t = 90_000; down = false;
    await expect(check()).rejects.toThrow('Workflow API 503');
    expect(calls).toBe(2);
    t = 120_000;
    await check();
    expect(calls).toBe(3);
  });
  it('shares one call between requests that come at once', async () => {
    let calls = 0;
    const check = cachedFor(60_000, () => { calls++; return new Promise<void>(r => setTimeout(r, 10)); }, () => 0);
    await Promise.all([check(), check(), check()]);
    expect(calls).toBe(1);
  });
});

describe('missingSamples (every demo sample lift is in the bucket)', () => {
  it('names the keys a HEAD finds missing', async () => {
    const { missingSamples } = await import('../../web/lib/health');
    const have = new Set(['samples/good.mp4']);
    expect(await missingSamples(async k => (have.has(k) ? { bytes: 1 } : null), ['samples/good.mp4', 'samples/close.mp4'])).toEqual(['samples/close.mp4']);
    expect(await missingSamples(async () => ({ bytes: 1 }), ['samples/good.mp4'])).toEqual([]);
  });
});

describe('parts.judge_commit on /healthz (2.1)', () => {
  const h = { ok: true, commit: 'd8dae01', parts: { web: 'ok' } };
  it('gives the judge\'s latest commit, short, with its time, and never changes ok', () => {
    const at = '2026-12-02T12:00:00.000Z';
    expect(withJudgeCommit(h, { commit: 'd8dae01f00ba7', at })).toEqual({ ok: true, commit: 'd8dae01', parts: { web: 'ok', judge_commit: 'd8dae01', judge_commit_at: at } });
    expect(withJudgeCommit({ ...h, ok: false }, { commit: 'abc1234', at }).ok).toBe(false);
  });
  it('says "none yet" before the judge has reported one', () => {
    expect(withJudgeCommit(h, null).parts).toEqual({ web: 'ok', judge_commit: 'none yet', judge_commit_at: 'none yet' });
  });
});
