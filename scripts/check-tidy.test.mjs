import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  crowded,
  offered,
  taken,
  unmarked,
  unowned,
  without,
} from './check-tidy.mjs';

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

test('what a document says is not there yet has the item that will make it', () => {
  const said = (text) => unowned(text).map(([line]) => line);
  assert.deepEqual(said('하늘 사진 모음은 아직 | 다음'), [1]);
  assert.deepEqual(said('됩니다.\n화면은 아직입니다. 끝.'), [2]);
  assert.deepEqual(said('자간은 아직 그대로이고 화면이 없습니다.'), [1]);
  assert.deepEqual(said('하늘 사진 모음은 아직(N-14).'), []);
  // What is going on at the moment, not a gap.
  assert.deepEqual(said('답이 아직 없으면 기다립니다.'), []);
  assert.deepEqual(said('아직 채우지 않은 나머지는 보이지 않습니다.'), []);
});

test('every command of the other programs is here, someone’s to make, or left out for a reason', () => {
  const items = new Map([
    ['N-22', '대기'],
    ['N-15', '끝'],
  ]);
  const wrong = (row) =>
    unmarked(`| 명령 | 표시 | 우리의 답 |\n| --- | --- | --- |\n${row}`, items);
  assert.deepEqual(wrong('| Crop | 있음 | 자르기(C) |'), []);
  assert.deepEqual(wrong('| Rotate View | N-22 | |'), []);
  assert.deepEqual(wrong('| Notes | 뺌 | 글자 레이어로 |'), []);
  assert.equal(wrong('| Crop | | |').length, 1);
  assert.equal(wrong('| Crop | 있음 | |').length, 1);
  assert.equal(wrong('| Crop | N-99 | |').length, 1);
  assert.equal(wrong('| Crop | N-15 | |').length, 1);
});
