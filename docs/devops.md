# First Meet: how it runs

This describes how First Meet runs, from the code on `main` (plan section 2 and phase 9). Each part names the file it
comes from, so this page can be checked against the code. Load test numbers go in [Load test results](#load-test-results).
Every one of them is blank until the run on staging fills it in.

## Architecture

```
phone ──HTTPS──▶ web service (Next.js 15, Node 22, Render)        ──▶ Postgres (Render)
  │                ├─ pages, API, live updates (pg_notify fm_live)
  │                ├─ dispatcher: a tick every 2 s (web/lib/dispatcher.ts)
  │                └─ judging: the web service judges from posted points
  │                         │ starts runs (Render API, POST /v1/task-runs)
  │                         ▼
  │              judge Workflow (Python, Render Workflows, 2 CPU / 4 GB)
  │                ├─ find_poses: a worker that claims attempts and posts their points
  │                ├─ render_clip: draws her 1080×1920 card clip
  │                └─ referee_frames: frames for the referee's view
  │                         │ signed URLs
  └──signed PUT──▶ Cloudflare R2 (clips, posters, cards, health/ok.txt, sample clips)
```

- **Web service** (`render.yaml`: `first-meet-web` from `main`, `first-meet-web-staging` from `staging`). It runs
  the site, the API, the live stream, the dispatcher and the judging itself. `DISPATCHER=off` turns the dispatcher
  off, and the dev server and tests run that way.
- **Postgres:** one database. Production uses schema `public` and staging uses `staging` (`DB_SCHEMA`). Migrations
  run from `scripts/migrate.mjs`.
- **R2:** the phone uploads her clip straight to R2 with a signed multipart upload (`web/lib/uploads.ts`). The clip
  never passes through Render.
- **Judge Workflow** (`worker/main.py`). There's one Workflow each for production and staging. Its task retries are
  set to 0, because the web service owns retrying (plan 2.3).
- **`render.yaml` is out of date.** It lists only the two web services, on the free plan. The database, the
  Workflows and the uptime cron were made in the Dashboard. A Docker or Python Workflow can't be described in
  `render.yaml`. So `render.yaml` is not the full picture of what runs.

## The queue

`web/lib/queue.ts` (plan 3.9).

1. `POST /api/attempts/:id/uploaded` checks that the object is in R2 (`markUploaded`). Then it puts a `poses` row
   in `judge_queue`, with a lease length of `LEASE_BASE_S` (120 s) plus the clip's length.
2. A worker asks `POST /api/internal/next`. `claimNext` takes the oldest row whose `next_try_at` has come, with
   `FOR UPDATE SKIP LOCKED`, and gives it a lease.
3. The worker posts points twice to `/api/internal/poses`: pass 1 at 5 fps, then pass 2 in 15 fps windows. The web
   service judges (`takePoses`), saves the call, logs a `judged` event with `upload_to_lights_s` and `worker_id`, and
   tells the phone over `pg_notify`.
4. Clip jobs (`kind = 'clip'`, `web/lib/card/clip-job.ts`) share the table. Their lease is `CLIP_LEASE_S` (300 s), and
   a clip is at most `CLIP_MAX_MS` (15 s). Clip runs start only when no attempt is waiting for poses.
5. All internal calls are signed with HMAC over `<unix seconds>.<body>` (`JUDGE_CALLBACK_SECRET`, `web/lib/hmac.ts`).

## Workers and the dispatcher

`web/lib/dispatcher.ts`. Each tick, every 2 s, runs under the Postgres advisory lock `0x464D4431`, so only one web
instance dispatches at a time.

1. `expireLeases`: leases that ran out. See [Retries](#retries).
2. `expireClipLeases`: the same for clip jobs.
3. Workers not seen for 60 s that hold nothing are marked ended.
4. A worker that hasn't asked for work 2 minutes after its start: its run's status is read from Render. If the run
   failed, a `worker_failed` event is logged.
5. It counts what's waiting, what's starting and the idle workers.
6. If the load test's switch is on, it stops here and starts nothing (`blockedBy: 'paused'`). See below.
7. `want = waiting − starting − idle`. That is capped by these budgets (env, per minute):
   `RUN_STARTS_PER_MIN` (10), `CPU_PER_MIN` (4, at `CPU_PER_RUN` = 2 a run) and `WORKERS_MAX` (30). Clip workers
   are capped at `CLIP_RUNS_MAX` (2). Each start logs `run_start`, and a refused one logs `run_start_failed`
   with Render's status. A 429 is Render's 50 starts a minute.
8. Once a minute, `queueSettledClips` queues clips for totals that have settled.

**A worker** (`find_poses` in `worker/main.py`) is one long run. It asks for the next attempt until nothing has
come for `WORKER_IDLE_S` (20 s), or until `WORKER_MAX_S` (15 minutes) has passed. Then it posts `worker-done` with
the number of attempts it did. A warm worker skips the start and the model load, about 3 s (plan 2.3). This is how
the design stays under Render Hobby's 16 CPU a minute for new runs: runs that are already going don't count
against it. Calls to the web service that come back 429, 502, 503 or 504 are tried again after 2, 5 and 10 s
(`EDGE_AGAIN`). A clip worker (`render_clip`) waits up to `CARD_WAIT_S` (150 s) for her end card.

**The load test's switch** (`web/lib/load-test.ts`, phase 9). `POST /api/signin/test` with `who=pause-starts`
(`minutes`, 5 by default and 10 at most) sets `ops_settings.load_paused_until`. `who=resume-starts` clears it.
The dispatcher honours it only when `STAGING_TEST_SIGNIN=on` and the service isn't production's. The route answers
404 anywhere else, like every other `/api/signin/test` path. A value set further ahead than the cap is ignored. So
the switch can't stop production, and it can't stop staging for longer than 10 minutes.

## Retries

There's no retry inside a task. Every retry is the web service's, through the lease.

| What failed | What happens | Where |
|---|---|---|
| A worker dies or is cancelled while holding an attempt | The lease runs out: the first time, it is requeued with `next_try_at = now`. The second time, it becomes a `judge_unavailable` close call. | `expireLeases` |
| A worker can't read a clip, or a post is refused | That attempt alone becomes a `judge_unavailable` close call, and the worker goes on | `workerFailed`, `/api/internal/failed` |
| Render refuses a run start (429 or 5xx) | `run_start_failed` is logged, and the next tick tries again. After failed starts, an attempt still waiting 15 minutes after its upload becomes a `judge_unavailable` close call. | dispatcher tick, `giveUpWaiting` |
| A run never asks for work | After 2 minutes, its status is read from Render, and `worker_failed` is logged | dispatcher step 4 |
| A clip run fails | It gets two tries (`clip_requeued`, then `clip_failed`). After that she keeps her card without the clip, or her old clip on a re-make, and `/ops` names it. | `clip-job.ts`, `clip-remake.ts` |
| A web call from a worker fails at the edge | It is tried again after 2, 5 and 10 s | `worker/main.py` `post_again` |

A lifter always gets lights: either a call or a close call that says the judge was unavailable (plan 3.11).

## CI/CD

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request.

| Job | What it runs |
|---|---|
| `check` | typecheck, lint, unit tests, DB tests, migrations twice (public, then staging), the build |
| `load` | installs k6 v2.4.0 and checks its sha256. Runs `k6 inspect` on each part, `bash -n load/failure.sh`, and `node load/smoke/run.mjs` against a local stand-in. |
| `judge` | the judge in headless Chromium on the test clips and the sample lifts (`tests/judge/judge.spec.ts`) |
| `worker` | the Python worker's tests (MediaPipe, both passes, all six clips) |
| `e2e` | On a pull request: moves `staging` to the PR's commit, waits until staging's `/healthz` reports that commit (`scripts/wait-for-staging.mjs`), then runs Playwright against staging. On `main`: runs against the built site. One PR is on staging at a time. |
| `e2e-remake` | Item 119's clip re-make on staging, about 25 minutes, on pull requests only |

**Deploys:** production deploys from `main` when checks pass (`autoDeployTrigger: checksPass`). Staging deploys on
every commit to the `staging` branch, which CI moves. A changed Render setting takes effect only after a deploy.
The Workflows deploy from the same repo in the Dashboard. `/ops` shows a warning when the web commit and the judge
commit differ.

## Staging

- Service `first-meet-web-staging`, schema `staging`, and its own judge Workflow and R2 prefix.
- `STAGING_TEST_SIGNIN=on` opens `/api/signin/test`. That is test sign-ins, the end-to-end tests' meet, and phase 9's
  `load-total`, `pause-starts` and `resume-starts`. It is never on production, and the route answers 404 there.
- Budgets (plan 2.1): staging normally has 10 starts and 4 CPU a minute, and production has 30 and 12. For the load
  test they are swapped by hand, then swapped back.
- Demo caps (`web/lib/demo.ts`): `DEMO_RUNS_PER_LIFTER_PER_DAY` (30) and `DEMO_RUNS_PER_DAY` (300 by default; 1,000
  on staging).

## Monitoring

- **`/healthz`** (`web/lib/health.ts`) checks `db`, `r2` (a HEAD on `health/ok.txt`, and that the sample clips are
  there) and `judge` (one Workflow API list call, cached for 60 s). It returns 200, or 503 naming the part that
  failed. It also reports the running commit, which CI waits on. `FAULT=db` fakes a database failure for the check
  in piece 21.
- **Uptime** (`scripts/uptime.mjs`) runs from GitHub every 15 minutes (`.github/workflows/uptime.yml`, `HEALTH_URL`).
  The plan's Render cron job runs the same script. Two failures in a row open a GitHub issue, and a pass closes it.
- **`/status`** is the public page: whether the judge is up, and the speed of lights.
- **`/ops`** is for the team (`web/lib/ops.ts`):
  - the queue: waiting, the oldest, close calls
  - upload to lights, median and p95, over 15 minutes and 24 hours
  - pose seconds
  - workers alive
  - starts and CPU against their budgets
  - errors (`run_start_failed`, `worker_failed`, `requeued`, `error`)
  - demo runs against their caps
  - web and judge commits
- **Events** (`events` table) are the trail the load collectors read: `judged`, `close_call`, `run_start`,
  `run_start_failed`, `worker_failed`, `clip_queued`, `clip_requeued`, `clip_failed` and `clip_rendered`.

## Failure modes

| Failure | What a lifter sees | What we see | Recovery |
|---|---|---|---|
| The Workflow is down, or starts are refused | Slower lights. After 15 minutes waiting, a close call: judge unavailable. | `run_start_failed` on `/ops`. `/healthz` `judge` 503. An uptime issue. | Automatic when starts work again |
| Workers die mid-attempt | Lights about 2 minutes later (one retry), or a close call | `requeued`, then `close_call` events | The lease |
| Render's 16 CPU a minute or 50 starts a minute | The queue grows, and lights are slower | `run_start_failed` 429, and waiting on `/ops` | Warm workers take several attempts each, and the budget spaces out starts |
| Database down | The site errors | `/healthz` `db` 503, and an issue within 30 minutes | Render's database |
| R2 down, or a sample is missing | Uploads refused (3.11 sheet), or a demo 503 | `/healthz` `r2` or `samples` 503 | Put the object back |
| Web service out of memory (512 MB on Starter) | A restart, and dropped live streams | Render's metrics and events | Card cache is capped at 48 MB, about 70 lifters (`card-draw.ts`) |
| A clip fails | Her card without the clip | `clip_failed` on `/ops` | Two tries, then "Try again" |

## Cost per lifter

The method, from the plan's prices. The Workflow runs on 2 CPU / 4 GB at **$0.40 an hour** while running, which is
$0.000111 a second (plan 2.3). Bandwidth out costs $0.15/GB, and uploads go to R2.

- **Poses, a warm worker:** about 5 s for a Barbell attempt (plan 2.3), so about $0.0006. A lifter has 9
  attempts: about $0.005.
- **Poses, a cold worker on a quiet day:** the start and model load (about 3 s), about 8 s of poses, and the 20 s
  idle tail. That is about 31 s, or $0.0034 an attempt, and up to about $0.03 for 9.
- **Her clip:** one `render_clip` job. Its cost per clip = *[blank: clip worker seconds per clip, from the load
  run]* × $0.000111.
- **Bandwidth:** about 0.04 MB of pages and polls an attempt, plus her card (about 0.5 MB): under $0.0002.
- **Per lifter, a meet weekend:** *[blank: (Workflow seconds in the run ÷ lifters), from Render's usage page for
  the window]*. The plan's estimate is about $5 of Workflow time for about 1,200 attempts. That is about $0.004 an
  attempt and $0.04 a lifter.

## Load test results

Staging, k6 v2.4.0. How to run it is in [`load/README.md`](../load/README.md). Every value marked **[blank]** is
filled in from the run, and the "from" column says where each one is read. Done means: 0 lost, a median of 60 s or
less, the burst drained in 15 minutes or less, the card numbers met, and piece 21 done.

Run: date **[blank]**, `RUN_ID` **[blank]**, web commit **[blank]**, judge commit **[blank]**. Budgets during the
run: **[blank]** starts and **[blank]** CPU a minute.

| | Steady (25/min × 30) | Burst (300 in 1 min) | Failure (25/min × 5, judge down) | From |
|---|---|---|---|---|
| attempts uploaded | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` `uploaded` |
| upload to lights, median (s) | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` |
| upload to lights, p95 (s) | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` |
| longest queue (attempts) | **[blank]** | **[blank]** | **[blank]** | `watch-queue.mjs` worst, `collect.mjs` |
| 429s (run starts / web) | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` `run_start_429`, `render-metrics.mjs` |
| most workers alive | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` |
| attempts per worker | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` |
| lost (must be 0) | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` `lost` |
| judge-unavailable close calls | **[blank]** | **[blank]** | **[blank]** | `collect.mjs` |
| burst drain, first upload to last call (≤ 15 min) | | **[blank]** | | `collect.mjs` `drain_s` |
| runs cancelled | | | **[blank]** | `cancel-workers.mjs` |
| web peak memory (MB of 512) | **[blank]** | **[blank]** | **[blank]** | `render-metrics.mjs` |
| web peak CPU | **[blank]** | **[blank]** | **[blank]** | `render-metrics.mjs` |
| sent from Render (GB) | **[blank]** | **[blank]** | **[blank]** | k6 `data_received`, `render-metrics.mjs` |

**Cards (item 120, 200 totals in 1 minute):**

| | Value | From |
|---|---|---|
| Story PNGs asked for, and failed | **[blank]**, **[blank]** | k6 `fm_cards_asked`, `fm_cards_failed` |
| already drawn when asked (`X-Card-Kept: 1`) | **[blank]** of **[blank]** | k6 `fm_cards_kept` |
| card page opened to her Story shown, median and p95 (s) | **[blank]**, **[blank]** | k6 `fm_card_story_s` |
| total settled to her Story shown, median and p95 (s) | **[blank]**, **[blank]** | k6 `fm_card_total_s` |
| clip runs failed on the end card (must be 0) | **[blank]** | `collect.mjs --part cards` |
| clips rendered, and the time for all 200 to drain | **[blank]**, **[blank]** | `collect.mjs --part cards` |
| web peak memory during cards (MB of 512; the aim is under about 450) | **[blank]** | `render-metrics.mjs` |
| item 120's target | **[blank: set after the first measurement, per the plan]** | |

**Cost of the run:** Workflow time **[blank]** (the plan's estimate is about $5), and bandwidth out **[blank]** GB
(the estimate is 0.17 GB from the web service, and 1 to 2.2 GB counting the Workflow's sends; see `load/README.md`).

### How to run the test

The full steps are in [`load/README.md`](../load/README.md). In short:

1. Mail Walker the day before. Pick a quiet hour.
2. By hand, in Render: staging on Starter, the budgets swapped, and `DEMO_RUNS_PER_DAY` raised for the window. Then
   deploy staging.
3. Set `BASE_URL` (staging), `RUN_ID` and `SUMMARY_DIR`. Then run `k6 run load/steady.js`, `k6 run load/burst.js`,
   `load/failure.sh` (with `RENDER_API_KEY`, `RENDER_WORKFLOW_ID` and `JUDGE_WORKFLOW_SLUG`) and
   `k6 run load/cards.js`. Let each part drain first.
4. After each part: `node load/collect.mjs --run $RUN_ID --part <part>`, and `node load/render-metrics.mjs` for its
   window. Run `node load/watch-queue.mjs` alongside.
5. Swap the budgets and the demo cap back, and deploy both services. Fill in the blanks above.
