import assert from 'node:assert/strict';
import { test } from 'node:test';

import { partsOf, timed } from './e2e-part.mjs';

test('every file is in one part, and the parts take about as long', () => {
  const files = Array.from({ length: 97 }, (_, i) => ({
    key: `${i}.spec.ts`,
    seconds: ((i * 37) % 60) + 1,
  }));
  const parts = partsOf(files, 8);
  assert.deepEqual(
    parts.flatMap(({ keys }) => keys).sort(),
    files.map(({ key }) => key).sort(),
  );
  const times = parts.map(({ seconds }) => seconds);
  assert.ok(Math.max(...times) / Math.min(...times) < 1.05, `${times}`);
  assert.deepEqual(partsOf([...files].reverse(), 8), parts);
});

test('a file not timed yet takes the usual time', () => {
  assert.deepEqual(timed(['a', 'b', 'new'], { a: 10, b: 30, gone: 20 }), [
    { key: 'a', seconds: 10 },
    { key: 'b', seconds: 30 },
    { key: 'new', seconds: 20 },
  ]);
});
