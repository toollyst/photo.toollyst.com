// What `pnpm bench:engine` says when it could not measure, with a stand-in
// for pnpm: no build, no browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

const SCRIPT = join(import.meta.dirname, 'bench-engine.sh');

let folder;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'bench-engine-'));
  const program = (name, body) => {
    writeFileSync(join(folder, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(folder, name), 0o755);
  };
  // Asked for the names, it only answers; else it measures (`MEASURES`), and
  // ends as told (`ENDS`): a wrong name fails what reads the names, and
  // denoise's rows, which do not, are measured all the same.
  program(
    'pnpm',
    `echo "$*" >>"${folder}/calls"
case "$*" in *'the rows asked for are rows'*) checked=1 ;; esac
if [ -z "\${checked:-}" ] && [ -n "$MEASURES" ]; then
  echo '{}' >"$PERF_FILE"
  echo '| row |' >"\${PERF_FILE%.json}.md"
fi
exit "$ENDS"`,
  );
  program('uname', 'echo Linux');
});
afterEach(() => rmSync(folder, { recursive: true }));

const at = (name) => join(folder, name);
function bench({ ends, measures = '', ...env }) {
  const { PERF_ROWS, PERF_SKIP, ...rest } = process.env;
  const run = spawnSync('bash', [SCRIPT], {
    encoding: 'utf8',
    env: {
      ...rest,
      PATH: `${folder}${delimiter}${process.env.PATH}`,
      NOBUILD: '1',
      PERF_FILE: at('results.json'),
      ENDS: String(ends),
      MEASURES: measures,
      ...env,
    },
  });
  return { status: run.status, words: run.stdout + run.stderr };
}

test('a name there is no row of fails, whatever else could be measured, and the last numbers stay', () => {
  for (const name of ['PERF_ROWS', 'PERF_SKIP']) {
    writeFileSync(at('results.json'), 'the last run');
    const { status, words } = bench({
      ends: 1,
      measures: '1',
      [name]: 'denoise our part; no such row',
    });
    assert.equal(status, 1, name);
    assert.doesNotMatch(words, /The table/);
    assert.equal(readFileSync(at('results.json'), 'utf8'), 'the last run');
  }
});

test('nothing measured fails, and tells of no table, not even the last one', () => {
  writeFileSync(at('results.md'), 'the last run');
  const { status, words } = bench({ ends: 1 });
  assert.equal(status, 1);
  assert.match(words, /Nothing was measured/);
  assert.doesNotMatch(words, /The table|in the table/);
  assert.ok(!existsSync(at('results.md')));
});

test('a row that failed is in the table, and the rest is there to read', () => {
  const { status, words } = bench({
    ends: 1,
    measures: '1',
  });
  assert.equal(status, 0);
  assert.match(words, /Some rows failed: they are in the table/);
  assert.match(words, /The table: .*results\.md/);
});

test('rows by name are measured once their names are known', () => {
  const { status, words } = bench({
    ends: 0,
    measures: '1',
    PERF_ROWS: 'slider',
  });
  assert.equal(status, 0);
  assert.match(words, /The table: .*results\.md/);
  const calls = readFileSync(at('calls'), 'utf8').trim().split('\n');
  assert.equal(calls.length, 2);
  assert.match(calls[0], /the rows asked for are rows/);
});
