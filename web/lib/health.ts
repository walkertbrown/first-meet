// /healthz (plan 2.4): each part First Meet runs on, checked, with the commit this build is from.
// Phase 1 has only the web service; the database, R2 and the Workflow join their checks here as
// each is built (phase 2), and a part that fails turns the answer into a 503 naming it.
export type PartCheck = () => Promise<void>;
export type Health = { ok: boolean; commit: string; parts: Record<string, 'ok' | string> };

export async function checkHealth(parts: Record<string, PartCheck>, commit: string, timeoutMs = 5000): Promise<Health> {
  const out: Health['parts'] = {};
  await Promise.all(Object.entries(parts).map(async ([name, check]) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([check(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timed out')), timeoutMs); })]);
      out[name] = 'ok';
    } catch (e) {
      out[name] = (e as Error).message || 'failed';
    } finally {
      clearTimeout(timer);
    }
  }));
  return { ok: Object.values(out).every(v => v === 'ok'), commit: commit.slice(0, 7), parts: out };
}

/**
 * A check whose answer is kept for `ms` (plan 2.4: the Workflow API is one list call, cached for
 * 60 s). Calls inside the window, and calls while one is in flight, share its answer, up or down.
 */
export function cachedFor(ms: number, check: PartCheck, now: () => number = Date.now): PartCheck {
  let kept: { at: number; run: Promise<void> } | null = null;
  return () => {
    if (!kept || now() - kept.at >= ms) {
      const run = check();
      run.catch(() => {});
      kept = { at: now(), run };
    }
    return kept.run;
  };
}

/** The keys among `want` that aren't there (a HEAD answering null). */
export async function missingSamples(head: (key: string) => Promise<unknown>, want: string[]): Promise<string[]> {
  const have = await Promise.all(want.map(k => head(k)));
  return want.filter((_, i) => !have[i]);
}

/** `parts.judge_commit` and `parts.judge_commit_at` (2.1, NerdCider and The Playner, Dec 2): the commit in the judge
 *  Workflow's latest result, short, and that result's time, so a deploy can be checked from outside without signing in.
 *  A time from before the merge means nothing has been judged since, not an old judge. Information only: never `ok`. */
export function withJudgeCommit(h: Health, judge: { commit: string; at: string } | null): Health {
  return { ...h, parts: { ...h.parts, judge_commit: judge ? judge.commit.slice(0, 7) : 'none yet', judge_commit_at: judge ? judge.at : 'none yet' } };
}
