#!/bin/bash
# 24 MP out as each deep file, the build before against the build after
# (E-06): in pairs, each pair one right after the other, the first of the
# two changing every pair; three pairs, nine when they do not agree.
#   bash scripts/bench-deep-export.sh
# Both builds must be there: apps/web/out-before and apps/web/out (the test
# build, NEXT_PUBLIC_E2E=true). The times and the table go to $OUT.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${OUT:-$PWD/bench-deep-export}"
mkdir -p "$OUT"
export DEEP_FILE="$OUT/times.jsonl" BENCH=1
: >"$DEEP_FILE"
run() {
  local folder=out
  if [ "$1" = before ]; then folder=out-before; fi
  OUT="$folder" DEEP_BUILD="$1" DEEP_PAIR="$2" pnpm --filter @photo/web exec \
    playwright test bench/deep-export --project=bench --workers=1 --retries=0 --reporter=line --trace=off
}
for pair in 1 2 3 4 5 6 7 8 9; do
  if ((pair % 2)); then order=(before after); else order=(after before); fi
  for build in "${order[@]}"; do run "$build" "$pair"; done
  if ((pair < 3)); then continue; fi
  said=0
  node scripts/judge-deep-export.mjs "$DEEP_FILE" >"$OUT/table.md" || said=$?
  if ((said != 3)); then break; fi
done
cat "$OUT/table.md"
exit "$said"
