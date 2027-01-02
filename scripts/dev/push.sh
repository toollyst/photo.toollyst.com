#!/bin/bash
# The commits here to main, once the lint and the two checkers pass.
#   bash scripts/dev/push.sh      about 100 seconds; says "pushed …"
set -e
source "$(dirname "$0")/env.sh"
cd "$ROOT"
npx biome check . --diagnostic-level=error > "$DEV_OUT/biome.txt" 2>&1 || {
  echo "LINT FAILED, not pushed"
  grep "━" "$DEV_OUT/biome.txt"
  exit 1
}
pnpm -s check:loop > /dev/null || { echo "LOOP FAILED, not pushed"; exit 1; }
pnpm -s check:packages > /dev/null || { echo "PACKAGES FAILED, not pushed"; exit 1; }
git fetch -q origin main
git push -q origin HEAD:main || { echo "PUSH REFUSED"; exit 1; }
echo "pushed $(git log --oneline -1)"
