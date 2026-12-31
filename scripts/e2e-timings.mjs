// Brings home how long each spec file took in a CI run, for even parts
// (`scripts/e2e-part.mjs`):
//
//   node scripts/e2e-timings.mjs <run id>
//
// Reads the run's `times-*` artifacts with `gh` and writes
// apps/web/test-e2e/timings.json.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [run] = process.argv.slice(2);
if (!run) throw new Error('Say which run: node scripts/e2e-timings.mjs <id>.');
const REPO = 'toollyst/photo.toollyst.com';
const dir = mkdtempSync(join(tmpdir(), 'times-'));
const gh = (...args) =>
  execFileSync('gh', ['api', ...args], { maxBuffer: 1 << 28 });
const { artifacts } = JSON.parse(
  gh(`repos/${REPO}/actions/runs/${run}/artifacts?per_page=100`).toString(),
);
const times = {};
for (const { id, name } of artifacts) {
  if (!name.startsWith('times-')) continue;
  const zip = join(dir, `${name}.zip`);
  writeFileSync(zip, gh(`repos/${REPO}/actions/artifacts/${id}/zip`));
  execFileSync('unzip', ['-q', '-o', zip, '-d', join(dir, name)]);
  for (const file of readdirSync(join(dir, name)))
    for (const [spec, seconds] of Object.entries(
      JSON.parse(readFileSync(join(dir, name, file), 'utf8')),
    ))
      times[spec] = (times[spec] ?? 0) + seconds;
}
const count = Object.keys(times).length;
if (!count) throw new Error('That run has no times.');
const out = resolve(import.meta.dirname, '../apps/web/test-e2e/timings.json');
const sorted = Object.fromEntries(
  Object.entries(times).sort(([a], [b]) => (a < b ? -1 : 1)),
);
writeFileSync(out, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${count} spec files' times written.`);
