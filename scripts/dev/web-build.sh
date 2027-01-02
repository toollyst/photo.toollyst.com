#!/bin/bash
# The web's test build (`apps/web/out`), which scripts/dev/e2e.sh serves.
#   bash scripts/dev/web-build.sh       about 100 seconds; ends with ENDED
source "$(dirname "$0")/env.sh"
log=$DEV_OUT/web-build.txt
: > "$log"
cd "$ROOT/apps/web"
NEXT_PUBLIC_E2E=true NEXT_PUBLIC_ADS_ENABLED=false NEXT_PUBLIC_ANALYTICS_ENABLED=false pnpm build >> "$log" 2>&1
echo "ENDED $?" >> "$log"
tail -2 "$log"
