#!/bin/bash
# How soon a refined selection's edge follows a hand (docs/build/items/
# S-22.md, "손이 끊기지 않음", "놓은 뒤와 메모리"), in one command, on a Mac
# left alone meanwhile: installs, builds, measures three times, and puts the
# three together in s22-speed/table.md.
#   bash scripts/s22-speed.sh
# Gone once a real Mac's are read, with scripts/s22-speed.mjs.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/s22-speed"
mkdir -p "$out"
rm -f "$out"/*
awake=()
if [ "$(uname)" = Darwin ]; then awake=(caffeinate -dims); fi
pnpm install --frozen-lockfile
pnpm --filter @photo/web exec playwright install chromium
export BENCH=1 WORKERS=1
for run in 1 2 3; do
  echo "Run $run of 3"
  # What is over its limit fails a test: the table tells it.
  "${awake[@]+"${awake[@]}"}" bash scripts/e2e-web.sh bench/refine-edge \
    --project=bench --reporter=line >"$out/run-$run.log" 2>&1 || true
  if ! grep -q 'S-22 ' "$out/run-$run.log"; then
    tail -n 40 "$out/run-$run.log" >&2
    echo "Nothing was measured: why is above." >&2
    exit 1
  fi
  export NOBUILD=1
done
{
  uname -srm
  if [ "$(uname)" = Darwin ]; then sysctl -n machdep.cpu.brand_string hw.ncpu; else nproc; fi
  git log -1 --format='%h %s'
  grep -hom1 'screen: .*' "$out/run-1.log"
  echo
  node scripts/s22-speed.mjs "$out"/run-{1,2,3}.log
} >"$out/table.md"
cat "$out/table.md"
echo
echo "The table: $out/table.md"
