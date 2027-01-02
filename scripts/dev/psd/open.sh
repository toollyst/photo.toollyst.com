#!/bin/bash
# Opens the files of get.sh in the last web build (bench/files/psd-files.spec.ts)
# and puts what came out beside them, then says how far each is from the
# picture Photoshop kept in the file.
#   bash scripts/dev/psd/open.sh ''              all, about a minute and a half, in four runs
#   bash scripts/dev/psd/open.sh 'linear-burn'   those whose name matches
source "$(dirname "$0")/../env.sh"
export PSD_FILES=$DEV_OUT/psd/files PSD_ONLY=$1 BENCH=1 NOBUILD=1 E2E_PORT=4751
# The first run serves the app to the others, so they have to be as long:
# a few files go in one.
parts=4
[ -n "$1" ] && parts=1
for ((part = 0; part < parts; part++)); do
  (PSD_PART=$part/$parts WORKERS=1 bash "$ROOT/scripts/e2e-web.sh" bench/files/psd-files --project=bench --output="$DEV_OUT/psd/out$part" > "$DEV_OUT/psd/run$part.txt" 2>&1) &
  sleep 4
done
wait
python3 "$ROOT/scripts/dev/psd/compare.py" "$PSD_FILES" > "$DEV_OUT/psd/compared.txt" 2>&1
echo ENDED >> "$DEV_OUT/psd/compared.txt"
tail -2 "$DEV_OUT/psd/compared.txt"
