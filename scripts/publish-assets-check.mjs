// What `pnpm assets:publish` may put in the public toollyst/assets
// repository (RT-115). It lists every file the commit would carry and
// refuses system junk, a file where the site reads nothing, and a new photo
// with no line in CREDITS.md: a tag on jsDelivr never changes, so what goes
// up stays up.
//
//   git status --porcelain=v1 -z --untracked-files=all --no-renames \
//     | node scripts/publish-assets-check.mjs CREDITS.md
//
// Prints the list; exits 1 with the problems when there are any.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** A name the system leaves behind (Finder, Explorer, editors). */
const JUNK =
  /^(\.DS_Store|\._.*|\.Spotlight-V100|\.Trashes|\.fseventsd|\.AppleDouble|Thumbs\.db|ehthumbs\.db|desktop\.ini|\$RECYCLE\.BIN|.*~|\.~lock\..*)$/i;

const ID = '[a-z0-9]+(?:-[a-z0-9]+)*';
/** Where the site reads files (assetUrl in packages/site), and the repo's own pages. */
const PLACES = [
  // Each step's picture of a sample replay, and its before and after.
  new RegExp(`^photo/replays/(${ID})/(?:\\d{2}|before|after)\\.webp$`),
  // A home sample: its photo, result and project file.
  new RegExp(`^photo/samples/(${ID})\\.(?:jpg|webp|toollyst)$`),
  /^(?:README\.md|CREDITS\.md|\.gitignore)$/,
];
const LAYOUT =
  'photo/replays/<id>/NN.webp (or before.webp, after.webp), photo/samples/<name>.jpg|webp|toollyst, or README.md, CREDITS.md, .gitignore at the top';

/** "photo/samples/white-background-source.jpg" → "white-background". */
const sampleId = (name) =>
  name
    .split('/')
    .at(-1)
    .replace(/\.[^.]+$/, '')
    .replace(/-(?:source|result)$/, '');

/**
 * The names CREDITS.md credits, in backticks: those under a heading about
 * replays credit replays, the rest credit samples.
 */
function creditedIds(credits) {
  const replays = new Set();
  const samples = new Set();
  let inReplays = false;
  for (const line of credits.split('\n')) {
    if (line.startsWith('#')) inReplays = /replay/i.test(line);
    for (const [, token] of line.matchAll(/`([^`]+)`/g)) {
      (inReplays ? replays : samples).add(sampleId(token));
    }
  }
  return { replays, samples };
}

/** `git status --porcelain=v1 -z --no-renames` → [{ status, path }]. */
export function parseStatus(text) {
  return text
    .split('\0')
    .filter(Boolean)
    .map((entry) => ({ status: entry.slice(0, 2), path: entry.slice(3) }));
}

const changeOf = (status) =>
  status.includes('D')
    ? 'removed'
    : status === '??' || status[0] === 'A'
      ? 'new'
      : 'changed';

/**
 * The files the commit would carry and why it must not, if it must not.
 * `credits` is CREDITS.md as it will be published.
 */
export function checkAssets({ entries, credits }) {
  const files = entries.map(({ status, path }) => ({
    path,
    change: changeOf(status),
  }));
  const ids = creditedIds(credits);
  const problems = [];
  for (const { path, change } of files) {
    // Taking a file away publishes nothing.
    if (change === 'removed') continue;
    if (path.split('/').some((part) => JUNK.test(part))) {
      problems.push(
        `${path}: system junk. Delete it, or add it to the assets repo's .gitignore.`,
      );
      continue;
    }
    const [replay, sample] = PLACES.map((place) => place.exec(path));
    if (!replay && !sample && !PLACES[2].test(path)) {
      problems.push(`${path}: not where the site reads assets (${LAYOUT}).`);
      continue;
    }
    if (replay && !ids.replays.has(replay[1])) {
      problems.push(
        `${path}: no \`${replay[1]}\` in CREDITS.md under Sample replays.`,
      );
    }
    if (sample && !ids.samples.has(sampleId(path))) {
      problems.push(`${path}: no \`${sampleId(path)}\` in CREDITS.md.`);
    }
  }
  return { files, problems };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [creditsFile = 'CREDITS.md'] = process.argv.slice(2);
  let credits = '';
  try {
    credits = readFileSync(creditsFile, 'utf8');
  } catch {}
  const { files, problems } = checkAssets({
    entries: parseStatus(readFileSync(0, 'utf8')),
    credits,
  });
  for (const { path, change } of files) {
    console.log(`  ${change.padEnd(8)} ${path}`);
  }
  if (problems.length > 0) {
    console.error('');
    for (const problem of problems) console.error(`  ✗ ${problem}`);
    process.exit(1);
  }
}
