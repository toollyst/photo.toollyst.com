#!/usr/bin/env bash
#
# Publishes our images (the toollyst/assets repository) to jsDelivr and points
# the site at them. Heavy files never ship from Vercel; they go here instead.
#
#   pnpm assets:publish            # publish
#   pnpm assets:publish --dry-run  # show what would happen
#
# Steps, each skipped when already done, so it is safe to run again:
#   1. create the public GitHub repository if it doesn't exist
#   2. list the changed files and refuse junk, files outside the folders the
#      site reads and photos missing from CREDITS.md (also in a dry run;
#      scripts/publish-assets-check.mjs), then commit them and push main
#   3. tag the commit with the next version (v1, v2, …) and push the tag
#   4. set that tag in packages/editor/src/shared/config/cdn.ts
#   5. check that jsDelivr serves every file under photo/
#
# The assets checkout sits next to this project (../assets); set ASSETS_DIR to
# use another one. Needs git, gh (logged in), curl, perl and node.

set -euo pipefail

REPO='toollyst/assets'
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ASSETS_DIR="${ASSETS_DIR:-$ROOT/../assets}"
CDN_CONFIG="$ROOT/packages/editor/src/shared/config/cdn.ts"
DRY_RUN=false
[[ "${1:-}" == '--dry-run' ]] && DRY_RUN=true

step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
run() {
  if $DRY_RUN; then
    printf '  (dry run) %s\n' "$*"
  else
    "$@"
  fi
}
fail() {
  printf '\033[31m%s\033[0m\n' "$*" >&2
  exit 1
}

for tool in git gh curl perl node; do
  command -v "$tool" >/dev/null || fail "Missing $tool."
done
[[ -d "$ASSETS_DIR/.git" ]] || fail "No assets checkout at $ASSETS_DIR (set ASSETS_DIR)."
gh auth status >/dev/null 2>&1 || fail 'Log in first: gh auth login'
cd "$ASSETS_DIR"

step "1. Repository $REPO"
if gh repo view "$REPO" >/dev/null 2>&1; then
  echo '  exists'
else
  run gh repo create "$REPO" --public \
    --description 'Images for Toollyst sites, served through jsDelivr'
fi
if ! git remote get-url origin >/dev/null 2>&1; then
  run git remote add origin "https://github.com/$REPO.git"
fi

step '2. Commit and push main'
changed=false
if [[ -n "$(git status --porcelain)" ]]; then
  changed=true
  # Every file the commit carries, checked first (RT-115): no junk, nothing
  # outside the folders the site reads, no photo missing from CREDITS.md.
  echo '  files to publish:'
  git status --porcelain=v1 -z --untracked-files=all --no-renames |
    node "$ROOT/scripts/publish-assets-check.mjs" CREDITS.md ||
    fail 'Nothing was published. Fix the files above, then run this again.'
  run git add -A
  run git commit -m 'chore: update assets'
else
  echo '  nothing to commit'
fi
run git push -u origin main

step '3. Version tag'
# A new commit (even one a dry run only plans) always gets a new version.
tag=''
$changed || tag="$(git tag --points-at HEAD --list 'v*' | sort -V | tail -1)"
if [[ -n "$tag" ]]; then
  echo "  this commit is already $tag"
else
  last="$(git tag --list 'v*' | sort -V | tail -1)"
  last="${last#v}"
  tag="v$(( ${last:-0} + 1 ))"
  run git tag "$tag"
fi
run git push origin "$tag"

step "4. Point the site at $tag"
current="$(perl -ne 'print $1 if m{gh/toollyst/assets@(v\d+)}' "$CDN_CONFIG")"
if [[ "$current" == "$tag" ]]; then
  echo "  packages/editor/src/shared/config/cdn.ts already uses $tag"
else
  echo "  packages/editor/src/shared/config/cdn.ts: ${current:-none} → $tag"
  run perl -pi -e "s{(gh/toollyst/assets\@)v\d+}{\${1}$tag}" "$CDN_CONFIG"
fi

step '5. Check jsDelivr'
if $DRY_RUN; then
  echo '  (dry run) skipped'
  exit 0
fi
base="https://cdn.jsdelivr.net/gh/$REPO@$tag"
missing=0
while IFS= read -r file; do
  status=''
  # A new tag can take a moment to reach the CDN.
  for attempt in 1 2 3 4 5 6; do
    status="$(curl -s -o /dev/null -w '%{http_code}' "$base/$file")"
    [[ "$status" == 200 ]] && break
    sleep $(( attempt * 2 ))
  done
  printf '  %s %s\n' "$status" "$file"
  [[ "$status" == 200 ]] || missing=$(( missing + 1 ))
done < <(git ls-files 'photo/*')
(( missing == 0 )) || fail "$missing file(s) not served yet. Run this again in a minute."

step 'Done'
if [[ "$current" != "$tag" ]]; then
  echo "  The site now points at $tag. Commit packages/editor/src/shared/config/cdn.ts, then deploy."
else
  echo '  Every file is live. Nothing to change on the site.'
fi
