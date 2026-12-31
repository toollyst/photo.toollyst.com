import assert from 'node:assert/strict';
import { test } from 'node:test';

import { crowded, offered, taken, without } from './check-tidy.mjs';

test('a folder is told by the source files right in it', () => {
  const files = [
    ...Array.from({ length: 4 }, (_, i) => `a/${i}.ts`),
    'a/b/deep.ts',
    'a/words.md',
  ];
  assert.deepEqual(crowded(files, 3), [['a', 4]]);
  assert.deepEqual(crowded(files, 4), []);
});

const index = `// A package.
export { one, type Two } from './a';
// Three.
export {
  /** Kept. */
  four as three,
  type Five,
} from './b';
export type { Six } from './c';
export { theirs } from 'elsewhere';
`;

test('what a package offers, by the names it has outside', () => {
  assert.deepEqual([...offered(index)], ['one', 'Two', 'three', 'Five', 'Six']);
});

test('what code takes: in a list, renamed, later, and all of it', () => {
  const code = `
import { one as first, type Two } from '@photo/x';
const { three } = await import('@photo/x');
const load = async () => (await import('@photo/x')).four;
import('@photo/x').then(({ five }) => five);
type Six = import('@photo/x').Six;
export { seven } from '@photo/x';
import { eight } from '@photo/xy';
`;
  assert.deepEqual([...taken(code, ['@photo/x'])].sort(), [
    'Six',
    'Two',
    'five',
    'four',
    'one',
    'seven',
    'three',
  ]);
  const mocked = "const x = await real<typeof import('@photo/x')>(); x.nine();";
  assert.ok(taken(mocked, ['@photo/x']).has('nine'));
  assert.equal(taken("import * as x from '@photo/x';", ['@photo/x']), null);
});

test('names taken off, and a statement left empty', () => {
  const left = without(index, new Set(['Two', 'three', 'Five', 'Six']));
  assert.deepEqual([...offered(left)], ['one']);
  assert.ok(left.includes("from 'elsewhere'"));
  assert.ok(!left.includes('./b'));
});
