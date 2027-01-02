#!/bin/bash
# Some E2E specs on the last web build, one at a time by hand. W is the
# number of workers. What they say goes to $DEV_OUT/e2e.txt, which ends
# with ENDED; the contexts of failures to $DEV_OUT/e2e/.
#   W=3 bash scripts/dev/e2e.sh "retouch/fill" --project=desktop -g "another photo"
source "$(dirname "$0")/env.sh"
specs=$1
shift
NOBUILD=1 E2E_PORT=${E2E_PORT:-4738} WORKERS=${W:-3} bash "$ROOT/scripts/e2e-web.sh" "$specs" "$@" --output="$DEV_OUT/e2e" > "$DEV_OUT/e2e.txt" 2>&1
echo ENDED >> "$DEV_OUT/e2e.txt"
tail -15 "$DEV_OUT/e2e.txt"
