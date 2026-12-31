// One part of the web's end-to-end tests, for a machine of its own in CI:
//
//   node scripts/e2e-part.mjs 2/8 --project=desktop --project=mobile
//
// Playwright's `--shard` gives every part as many tests, whatever they take:
// the longest took half as long again as the shortest. Here each spec file
// goes to the part with the least to do so far, the longest first, by how
// long it took in CI (`apps/web/test-e2e/timings.json`, renewed by
// `scripts/e2e-timings.mjs`). Every file is in just one part, one without a
// time yet as long as the usual.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '../apps/web');
const TIMES = join(WEB, 'test-e2e/timings.json');

/** Files (`{ key, seconds }`) in `count` parts as even as the longest first makes them; the same files, the same parts. */
export function partsOf(files, count) {
  const parts = Array.from({ length: count }, () => ({ seconds: 0, keys: [] }));
  const longest = [...files].sort(
    (a, b) => b.seconds - a.seconds || (a.key < b.key ? -1 : 1),
  );
  for (const { key, seconds } of longest) {
    const least = parts.reduce((a, b) => (b.seconds < a.seconds ? b : a));
    least.seconds += seconds;
    least.keys.push(key);
  }
  return parts;
}

/** Files with how long each takes: the usual time for one not timed yet. */
export function timed(keys, times) {
  const known = Object.values(times).sort((a, b) => a - b);
  const usual = known[known.length >> 1] ?? 1;
  return keys.map((key) => ({ key, seconds: times[key] ?? usual }));
}

/** The spec files of some projects. */
function specsOf(projects) {
  const { stdout, status, stderr } = spawnSync(
    'pnpm',
    ['exec', 'playwright', 'test', ...projects, '--list', '--reporter=json'],
    { cwd: WEB, encoding: 'utf8', maxBuffer: 1 << 28 },
  );
  if (status !== 0) throw new Error(stderr || stdout);
  const report = JSON.parse(stdout.slice(stdout.indexOf('{')));
  return [...new Set(report.suites.map((suite) => suite.file))].sort();
}

function main([part, ...args]) {
  const [index, count] = part.split('/').map(Number);
  if (!(index >= 1 && index <= count)) throw new Error('Say which part: 2/8.');
  const projects = args.filter((arg) => arg.startsWith('--project='));
  const times = existsSync(TIMES)
    ? JSON.parse(readFileSync(TIMES, 'utf8'))
    : {};
  const mine = partsOf(timed(specsOf(projects), times), count)[index - 1];
  console.log(
    `Part ${part}: ${mine.keys.length} files, about ${Math.round(mine.seconds / 60)} min of tests.`,
  );
  const names = mine.keys.map(
    (file) => `test-e2e/${file.replaceAll('.', '\\.')}$`,
  );
  const { status } = spawnSync(
    'pnpm',
    ['exec', 'playwright', 'test', ...names, ...args],
    { cwd: WEB, stdio: 'inherit' },
  );
  process.exit(status ?? 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2));
}
