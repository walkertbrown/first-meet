# First Meet load test (phase 9)

The k6 load test from the plan's phase 9, "Meet weekend at scale". It runs against **staging only**,
at a quiet hour, after the team has mailed Walker the day before. Nothing in this folder has a
default remote: every script needs `BASE_URL`, so nothing is loaded by mistake.

| File | What it is |
|---|---|
| `steady.js` | 25 attempts a minute for 30 minutes (750) |
| `burst.js` | 300 uploads in one minute |
| `failure.js`, `failure.sh` | 25 a minute for 5 minutes (125) while the judge goes down: starts stop, runs in flight are cancelled |
| `cards.js` | 200 totals settling in one minute, each lifter's Story timed on her card page (item 120) |
| `lib.js`, `config.js`, `parse.js` | the virtual lifter (the phone's own calls), settings, summary |
| `cancel-workers.mjs` | cancels in-flight `find_poses` runs through Render's API |
| `collect.mjs` | the numbers k6 can't see, from staging's database, read only |
| `watch-queue.mjs` | samples the queue every 5 s during a part, read only |
| `render-metrics.mjs` | the web service's peak memory, CPU, 429s and bandwidth, from Render's metrics API |
| `smoke/` | a stand-in server and a tiny run of everything above, for CI |

## What a virtual lifter does

The same calls a visitor's phone makes in the public demo (`web/lib/stage/uploader.ts`):

1. `POST /api/demo/start` (a new demo lifter named `Load <RUN_ID> <part> <vu>-<iter>`), then `GET /platform`, where her attempt's id is.
2. `POST /api/attempts/:id/upload` to start the multipart upload, again to sign part 1, `PUT` the clip straight to R2, `GET …/upload?upload_id=` for the part's ETag, then `POST /api/attempts/:id/uploaded` with the sample's stored command times.
3. `GET /api/attempts/:id` every 5 s (`POLL_S`; k6 has no SSE) until it is judged, a close call or void.

The clips are the real sample lifts in `content/samples/` (good lift, no lift, close call, in turn), never
synthetic ones. k6 only makes the requests above. It never fetches the pose model, JavaScript, fonts or any other asset.

The cards part uses staging's test route instead: `POST /api/signin/test` with `who=load-total` makes a demo
lifter with nine judged lifts on the sample good lift and lands her total through the real path (`clipAfterLights`:
her clip is queued and her cards are drawn ahead). She opens `/me/card` 5 to 30 s later and asks for her Story PNG.
The PNG answers `X-Card-Kept: 1` when it was already drawn.

## Before the run

These are Render settings. The load scripts don't change them; Walker or the team makes each change by hand.

- Staging is on Starter (#render-paid), and staging has `STAGING_TEST_SIGNIN=on` (`load-total`, `pause-starts` and `resume-starts` answer 404 anywhere else, and always on production).
- For the window only, staging has `LOAD_TEST_WINDOW=on` (ruled Dec 3, gap 17). Without it, `pause-starts` and `resume-starts` answer 404 on staging too, and the dispatcher ignores the switch. Set it in the same change as the budgets, and remove it in the change that puts them back.
- **Budgets swap (plan 2.1):** staging takes production's `RUN_STARTS_PER_MIN=30`, `CPU_PER_MIN=12`. Production takes staging's 10 and 4. Swap them back right after.
- **Demo cap:** the four parts upload about 1,175 judged attempts (750 + 300 + 125), and the cards part judges none. Staging's `DEMO_RUNS_PER_DAY` is 1,000, so raise it (say to 1,500) for the window, or the last parts get 429s (`fm_demo_cap_429`). Do it in the same change as the budgets, and put it back after. Each load lifter is a new demo lifter, so the per-lifter cap (30) never bites.
- A web service picks up a changed setting only after a deploy (`POST /v1/services/<id>/deploys`). A restart isn't enough.

## Running it

Install k6 v2.4.0 (CI pins it and checks its checksum). Pick one `RUN_ID` (1 to 12 letters, digits or dashes) for the whole run. The collectors find the lifters by it.

```sh
export BASE_URL=https://first-meet-web-staging.onrender.com RUN_ID=p9a SUMMARY_DIR=/tmp/fm-load
mkdir -p $SUMMARY_DIR

# in a second terminal, for each part: the queue as the dispatcher sees it
DATABASE_URL=<staging> node load/watch-queue.mjs

k6 run load/steady.js        # 30 min, plus each lifter's wait
DATABASE_URL=<staging> node load/collect.mjs --run $RUN_ID --part steady

k6 run load/burst.js         # 1 min of uploads; lifters wait up to 30 min for lights
DATABASE_URL=<staging> node load/collect.mjs --run $RUN_ID --part burst

load/failure.sh              # see below
DATABASE_URL=<staging> node load/collect.mjs --run $RUN_ID --part failure

k6 run load/cards.js
# wait for the 200 clips to drain (two render_clip runs at once), then:
DATABASE_URL=<staging> node load/collect.mjs --run $RUN_ID --part cards

# the web service over each part's window (collect.mjs prints window_from / window_to)
RENDER_API_KEY=… node load/render-metrics.mjs --from <window_from> --to <window_to>
```

Let parts drain before the next one starts. Otherwise one part's queue is counted in the next part's numbers.
Settings: `RATE`, `MINUTES`, `COUNT`, `POLL_S` (5), `MAX_WAIT_S` (1500; burst 1800), `MAX_VUS`,
`CARD_ASK_MIN_S`/`CARD_ASK_MAX_S` (5/30), `CARD_WAIT_S` (180). Each file's header lists its own.

`DATABASE_URL` is staging's external URL and `DB_SCHEMA` defaults to `staging`. The collectors open every
transaction read only and print numbers only, never names, ids or values from the environment.

### The failure part, step by step

`failure.sh` needs `BASE_URL`, `RUN_ID`, `RENDER_API_KEY`, `RENDER_WORKFLOW_ID` (staging's judge,
`wfl-dboih4p5efls73dvtg1g`) and `JUDGE_WORKFLOW_SLUG` (the Workflow's slug, as staging's web service has it).

1. It starts `k6 run failure.js`: 25 attempts a minute for 5 minutes.
2. After `PAUSE_AT_S` (60 s), when workers are in flight, it runs `node cancel-workers.mjs --pause --minutes 5`:
   - `POST /api/signin/test who=pause-starts minutes=5` turns on staging's switch. While it is on, the dispatcher's tick still ends leases that ran out and requeues their attempts, but it starts no run of any kind (`blockedBy: 'paused'`). The switch ends by itself after its minutes (10 at most). The dispatcher ignores it on production, without `STAGING_TEST_SIGNIN=on` or `LOAD_TEST_WINDOW=on`, and when it is set further ahead than its cap.
   - It lists the Workflow's `find_poses` runs that are `pending` or `running` (`GET /v1/task-runs`) and cancels each one (`DELETE /v1/task-runs/<id>`). It prints only the status codes and run ids. It refuses production's Workflow id. `--from db` takes the run ids of the workers the database has alive instead, and `--dry-run` lists without cancelling.
3. The cancelled workers' leases run out (2 minutes plus the clip's length). On the first expiry their attempts requeue, and a second expiry makes a `judge_unavailable` close call. When the switch ends, new workers start and the queue drains.
4. When every lifter has her lights or has waited `MAX_WAIT_S`, k6's teardown turns the switch off (`who=resume-starts`) to make sure.

The key goes only from the environment to `cancel-workers.mjs`, and nothing prints it. To stop the failure by
hand: `curl -X POST -d who=resume-starts $BASE_URL/api/signin/test`.

## After the run

1. Collect every part's numbers (`collect.mjs`, `render-metrics.mjs`) before anything is deleted.
2. Delete the run's load lifters from staging (ruled Dec 3, gap 16): `DATABASE_URL=<staging> node load/delete-lifters.mjs --run <RUN_ID> --dry-run`, then the same without `--dry-run`. It deletes only demo lifters named `Load <RUN_ID> …`, with every row of theirs, and refuses any schema but `staging`.
3. In one Render change, put both budgets and `DEMO_RUNS_PER_DAY` back and remove `LOAD_TEST_WINDOW`. Clear the /status message on staging and production.
4. Mail "budgets back" with the /healthz commit (ruled Dec 3, gap 18).

## The numbers, and where each comes from

| Result (`docs/devops.md`) | From |
|---|---|
| upload to lights, median and p95 | `collect.mjs` `upload_to_lights_median_s`/`_p95_s` (the server's own `upload_to_lights_s` on each `judged` event). k6's `fm_upload_to_lights_s` is the phone's view, to within one poll. |
| longest queue | `watch-queue.mjs` `worst: waiting` (as the dispatcher saw it), and `collect.mjs` `longest_queue` (uploaded and not yet called, at their most) |
| 429s | `collect.mjs` `run_start_429` (Render refused a run start), `render-metrics.mjs` `429s answered` (the web service, all of it), k6 `fm_http_429` and `fm_demo_cap_429` |
| most workers alive | `collect.mjs` `most_workers_alive` (poses and clips apart too) |
| attempts per worker | `collect.mjs` `attempts_per_poses_worker` |
| lost attempts (must be 0) | `collect.mjs` `lost`: uploaded and still not judged, a close call or void. `judge_unavailable` is counted apart, beside it, and does not fail this line (ruled Dec 3, gap 13). When `judge_unavailable_over_5pct` is true for the failure part (over 5% of its uploads), mail The Playner the number. |
| burst drain (≤ 15 min) | `collect.mjs` `drain_s` for burst: first upload to last call, and only when none is lost |
| card numbers (item 120) | k6 `fm_card_story_s` (card page opened to her Story shown), `fm_card_total_s`, `fm_cards_kept` of `fm_cards_asked`, `fm_cards_failed`. `collect.mjs --part cards` `clip_runs_failed_on_end_card` (must be 0). |
| peak memory and CPU against 512 MB | `render-metrics.mjs` |

## Bandwidth: what one full run sends from Render

Uploads go from k6 straight to R2 with signed URLs, so they never pass through Render. Traffic into Render is free
anyway. What Render bills is what it sends out. That is the web service's answers to the lifters (k6's
`data_received`, printed with GB and $ at the end of each part), plus the Workflow's own sends.

**Method.** Each response was measured on the app run locally (`next dev` on a local Postgres, 2026-12-03). The
counts per part come from the plan's numbers. About 450 B of headers was added to each response, and nothing was
taken off for gzip (k6 doesn't ask for it), so these are the upper figures.

| Response | Bytes |
|---|---|
| `/platform` page | 33,363 |
| attempt poll | 312 |
| small JSON or redirect (demo start, upload start, sign, parts, uploaded): five an attempt | about 250 |
| `/me/card` page | 29,262 |
| Story PNG, 1080 × 1920 | 438,993 |

| Part | Lifters | Polls each (assumed) | Sent |
|---|---|---|---|
| steady | 750 | 12 (lights in about 60 s) | 34.8 MB |
| burst | 300 | 90 (about 7.5 min on average to drain) | 31.8 MB |
| failure | 125 | 48 (about 4 min, through the outage) | 9.2 MB |
| cards | 200 | (one card page and one Story) | 93.9 MB |
| **web service to k6** | | | **0.17 GB, $0.03 at $0.15/GB** |

`load/helpers.mjs` `bandwidth()` does this sum, and `tests/unit/load-helpers.test.ts` checks it.

The Workflow sends too, and these figures are estimates, not measured:
- Each clip run fetches her end card from the web service: about 0.44 MB × 200 = 0.09 GB.
- Each clip run uploads her 1080 × 1920 clip, up to 15 s at CRF 20, to R2: about 3 to 8 MB × 200 = 0.6 to 1.6 GB.
- Each attempt posts its points to the web service in two passes: about 0.1 to 0.3 MB × 1,175 = 0.1 to 0.35 GB.

Whether Render meters a Workflow's sends the same way as a web service's isn't something I could check. If it does,
**one full run sends about 1 to 2.2 GB, $0.15 to $0.33**. If it doesn't, it sends 0.26 GB, $0.04. Either way, it is
small next to the plan's $5 of Workflow time. `render-metrics.mjs` prints the web service's bandwidth for the
window, so the real figure can replace this one.

## CI

The `load` job in `.github/workflows/ci.yml` installs pinned k6 and checks it against its checksum. It runs
`k6 inspect` on each part and `bash -n` on `failure.sh`. Then `node load/smoke/run.mjs` runs every part, tiny,
against `load/smoke/stub.mjs` on the runner, along with the failure wrapper's switch and cancel and the metrics
script. The arithmetic and the parsing are unit tests (`tests/unit/load-helpers.test.ts`). The collector's SQL runs
on Postgres (`tests/db/load-collect.test.ts`). The switch and the load-total route are tested in
`tests/db/load-test.test.ts` and `tests/unit/load-test-switch.test.ts`. Nothing in CI touches staging.
