// The load test's pure parts, with no k6 imports, so tests/unit/load-parse.test.ts runs them too.

/** Her attempt's id on her platform page: the `current` attempt in the page's data (escaped in the RSC payload). */
export function attemptIdFrom(html) {
  const m = /\\?"current\\?":\{\\?"id\\?":\\?"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(html || '');
  return m ? m[1] : null;
}

/** Her Story's path, from the Story image on her card page. */
export function storyPath(html) {
  const m = /\/api\/card\/([A-Za-z0-9_-]{8,64})\.png\?f=story/.exec(html || '');
  return m ? `/api/card/${m[1]}.png?f=story` : null;
}

/** A run id is 1 to 12 letters, digits or dashes: it goes into names, and the collector's LIKE. */
export function checkRunId(r) {
  if (!/^[A-Za-z0-9-]{1,12}$/.test(String(r ?? ''))) throw new Error('RUN_ID: 1 to 12 letters, digits or dashes');
  return r;
}

/** A load-test lifter's card name (at most 40 characters, as the demo keeps it). */
export const lifterName = (run, part, n) => `Load ${run} ${part} ${n}`.slice(0, 40);
