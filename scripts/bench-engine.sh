#!/bin/bash
# G5's answer in one command (docs/high-bit-pipeline.md §4), on a Mac left
# alone meanwhile: installs, builds, measures the GPU engine's whole table
# three times and judges it, then takes again (up to twice) the rows the
# machine was too busy to judge by.
#   pnpm bench:engine
#   PERF_ROWS='transform 45° + fill; slider' pnpm bench:engine   only those
#     (a name there is no row of fails, before anything is measured)
# It needs the network: the packages, Chromium, and for one row the real
# denoise model (about 91 MB, and ONNX Runtime); without it that row alone
# fails. What it can be told is in apps/web/test-e2e/engine/
# gpu-performance.spec.ts.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$(uname)" = Darwin ]; then
  # Looked at once, before anything: with less, the bench's own 8 GiB of
  # shots would go to the swap.
  free=$(vm_stat | awk '/page size of/ { page = $8 } /^Pages (free|inactive|speculative):/ { pages += $3 } END { print int(pages * page / 1000000000) }')
  if [ "$free" -lt 8 ]; then
    echo "Only $free GB of memory is free: 8 GB is needed. Close other apps and run this again." >&2
    exit 1
  fi
fi
export NEXT_PUBLIC_E2E=true NEXT_PUBLIC_ADS_ENABLED=false NEXT_PUBLIC_ANALYTICS_ENABLED=false
export PERF=1 PERF_ENGINES=gpu PERF_PASSES="${PERF_PASSES:-3}" PERF_SIZES="${PERF_SIZES:-24mp,preview}"
export PERF_ONLY="${PERF_ONLY:-layers,gallery,chain,slider,export,denoise,passes,screen}"
export PERF_FILE="${PERF_FILE:-$PWD/bench-engine/results.json}"
[[ "$PERF_FILE" = /* ]] || PERF_FILE="$PWD/$PERF_FILE"
mkdir -p "$(dirname "$PERF_FILE")"
awake=()
project=engine-gpu-performance
if [ "$(uname)" = Darwin ]; then
  # The page is told the machine's memory, as the desktop app tells it.
  export PERF_MEMORY="${PERF_MEMORY:-$(($(sysctl -n hw.memsize) / 1073741824))}"
  awake=(caffeinate -dims)
else
  export SWIFTSHADER=1
  project=engine-gpu-performance-swiftshader
fi
if [ -z "${NOBUILD:-}" ]; then
  pnpm install --frozen-lockfile
  pnpm --filter @photo/web exec playwright install chromium
  pnpm --filter @photo/web build
fi
bench() {
  "${awake[@]+"${awake[@]}"}" pnpm --filter @photo/web exec playwright test engine/gpu-performance \
    --project="$project" --workers=1 --retries=0 --reporter=line "$@"
}
measure() {
  bench && return
  if [ -s "$PERF_FILE" ]; then echo "Some rows failed: they are in the table."; fi
}
# A name there is no row of ends the command here: denoise's rows are taken
# without reading the names, and would leave a table all the same.
if [ -n "${PERF_ROWS:-}${PERF_SKIP:-}" ]; then
  bench --grep='the rows asked for are rows'
fi
again="${PERF_FILE%.json}.again"
table="${PERF_FILE%.json}.md"
# A round before this run's is not this run's.
rm -f "$PERF_FILE" "$again" "$table"
measure
if [ ! -s "$PERF_FILE" ]; then
  echo "Nothing was measured: why is above." >&2
  exit 1
fi
for round in 1 2; do
  [ "$(uname)" = Darwin ] && [ -s "$again" ] || break
  echo "Too busy to judge, taken again: $(cat "$again")"
  PERF_ROUND=$round PERF_ROWS="$(cat "$again")" PERF_SKIP='' PERF_ONLY=layers,gallery,slider,denoise measure
done
[ -s "$again" ] && echo "Still too busy to judge: $(cat "$again")"
echo "The numbers: $PERF_FILE"
if [ -s "$table" ]; then echo "The table:   $table"; fi
