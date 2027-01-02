# Where the scripts here are and where they write (not run by itself).
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
export DEV_OUT=${DEV_OUT:-/tmp/photo-dev}
mkdir -p "$DEV_OUT"
