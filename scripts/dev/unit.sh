#!/bin/bash
# Types and unit tests of the packages named, one after another.
#   bash scripts/dev/unit.sh doc engine editor     to $DEV_OUT/unit.txt, which ends with ENDED
source "$(dirname "$0")/env.sh"
log=$DEV_OUT/unit.txt
: > "$log"
for name in "$@"; do
  echo "== $name" >> "$log"
  cd "$ROOT/packages/$name" || continue
  npx tsc --noEmit >> "$log" 2>&1
  npx vitest run >> "$log" 2>&1
done
echo ENDED >> "$log"
grep -a "^== \|Tests \|FAIL\|error TS" "$log"
