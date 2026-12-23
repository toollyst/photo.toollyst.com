#!/bin/bash
# The web's E2E tests by hand: the test build, then the specs given.
#   bash scripts/e2e-web.sh engine/layers --project=engine
# NOBUILD=1 uses the last build; E2E_PORT another port, when another
# checkout is serving.
set -euo pipefail
cd "$(dirname "$0")/../apps/web"
export NEXT_PUBLIC_E2E=true NEXT_PUBLIC_ADS_ENABLED=false NEXT_PUBLIC_ANALYTICS_ENABLED=false
if [ -z "${NOBUILD:-}" ]; then pnpm build; fi
pnpm exec playwright test "$@" --workers "${WORKERS:-2}" --retries 0 --trace off
