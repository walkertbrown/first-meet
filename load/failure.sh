#!/usr/bin/env bash
# The failure part, whole (phase 9): 25 attempts a minute for 5 minutes on staging, and at PAUSE_AT_S (60) the
# judge goes down: staging's dispatcher stops starting workers (who=pause-starts, PAUSE_MIN minutes, 5) and every
# find_poses run in flight is cancelled through Render's API. Then nothing may be lost: the cancelled workers'
# leases run out (2 minutes plus the clip's length) and requeue, the switch ends by itself, new workers start and every attempt gets lights.
#   BASE_URL=<staging> RUN_ID=<id> RENDER_API_KEY=… RENDER_WORKFLOW_ID=<staging judge wfl-…> \
#     JUDGE_WORKFLOW_SLUG=<its slug> load/failure.sh
# The key only goes to cancel-workers.mjs, from the environment; nothing here prints it.
set -euo pipefail
cd "$(dirname "$0")"
: "${BASE_URL:?BASE_URL (staging) is needed}"
: "${RUN_ID:?RUN_ID is needed, so collect.mjs can find this run}"
: "${RENDER_API_KEY:?RENDER_API_KEY is needed for the cancel}"
: "${RENDER_WORKFLOW_ID:?RENDER_WORKFLOW_ID (staging judge) is needed}"
: "${JUDGE_WORKFLOW_SLUG:?JUDGE_WORKFLOW_SLUG (slug of the staging judge) is needed}"
PAUSE_AT_S="${PAUSE_AT_S:-60}"
PAUSE_MIN="${PAUSE_MIN:-5}"
K6="${K6:-k6}"

"$K6" run -e BASE_URL="$BASE_URL" -e RUN_ID="$RUN_ID" ${SUMMARY_DIR:+-e SUMMARY_DIR="$SUMMARY_DIR"} failure.js &
k6pid=$!
trap 'kill $k6pid 2>/dev/null || true' INT TERM
sleep "$PAUSE_AT_S"
echo "== $(date -u +%FT%TZ) the judge goes down: switch on for ${PAUSE_MIN} min, workers in flight cancelled"
node cancel-workers.mjs --pause --minutes "$PAUSE_MIN" || echo "cancel step: exit $?"
wait $k6pid
