import assert from 'node:assert/strict';
import { test } from 'node:test';

import { itemsOf, missingIn, problemsOf } from './check-build-loop.mjs';

const readme = (...states) =>
  `# x\n\n| E-01 | 표 밖 | 끝 |\n\n## 진행표\n\n| 번호 | 항목 | 크기 | 먼저 | 상태 |\n| --- | --- | --- | --- | --- |\n${states
    .map((state, i) => `| E-0${i + 1} | 이름 | 작음 | — | ${state} |`)
    .join('\n')}\n`;

const record = ({
  state = '끝',
  waits = '없음',
  criteria = '- [x] 된다',
  found = '| a | b | https://example.com |\n| c | d | `render/run.ts:3` |',
  rounds = '| 1 | 빠진 것 | 넣음 |\n| 2 | 0 | 확정 |',
  commits = '| `abc` | 만듦 |',
  checks = '| 1 | 봄 | 틀림 | 고침 |\n| 2 | 봄 | 통과 | 0 |',
  beside = '- 까닭을 말하는 점이 더 낫다',
} = {}) => `# E-01 이름

- 상태: ${state} (2회차)
- 기다리는 것: ${waits}

## 1. 기획서

**완료 기준**

${criteria}

## 2. 조사

| 무엇 | 알아낸 것 | 출처 |
| --- | --- | --- |
${found}

## 3. 기획서 확정

| 회차 | 새로 나온 것 | 어떻게 했나 |
| --- | --- | --- |
${rounds}

## 4. 개발

| 커밋 | 무엇 |
| --- | --- |
${commits}

## 5. 검증

| 회차 | 확인한 것 | 결과 | 고칠 것 |
| --- | --- | --- | --- |
${checks}

**나란히 놓고 보면**

${beside}
`;

test('reads the progress table alone', () => {
  assert.deepEqual(itemsOf(readme('끝', '대기')), [
    { id: 'E-01', state: '끝' },
    { id: 'E-02', state: '대기' },
  ]);
});

test('a whole record is done; one not begun needs none', () => {
  assert.deepEqual(missingIn('E-01', '끝', record()), []);
  assert.deepEqual(missingIn('E-01', '대기', null), []);
});

test('each state asks for what comes before it', () => {
  const lacks = (state, fields, word) => {
    const missing = missingIn('E-01', state, record({ state, ...fields }));
    assert.equal(missing.length, 1, missing.join('\n'));
    assert.match(missing[0], word);
  };
  lacks('기획', { criteria: '' }, /완료 기준이 없음/);
  lacks('확정', { found: '| a | b | `run.ts` |' }, /웹 출처/);
  lacks('확정', { found: '| a | b | https://a.b |' }, /코드의 자리/);
  lacks('개발', { rounds: '| 1 | 빠진 것 | 넣음 |' }, /확정한 회차/);
  // A later round that found something opens the plan again.
  lacks(
    '개발',
    { rounds: '| 1 | 0 | 확정 |\n| 2 | 또 나옴 | 넣음 |' },
    /확정한 회차/,
  );
  lacks('끝', { criteria: '- [x] 하나\n- [ ] 둘' }, /확인하지 않은/);
  lacks('끝', { commits: '' }, /커밋이 없음/);
  lacks('끝', { checks: '| 1 | 봄 | 틀림 | 하나 |' }, /검증 회차/);
  lacks('끝', { beside: '-' }, /견준 답/);
  lacks('기다림', {}, /기다리는 것/);
});

test('a record in another state than the table, or gone, is said', () => {
  assert.match(missingIn('E-01', '개발', record())[0], /진행표와 다름/);
  assert.match(missingIn('E-01', '기획', null)[0], /기록이 없음/);
});

test('three items at once at most; waiting ones are beside them', () => {
  const records = (states) => (id) =>
    record({ state: states[Number(id.slice(-1)) - 1], waits: 'Mac' });
  const four = ['개발', '검증', '기획', '확정'];
  assert.match(
    problemsOf(readme(...four), records(four)).at(-1),
    /한 번에 3개까지/,
  );
  const beside = ['기다림', '개발', '개발', '확정', '끝'];
  assert.deepEqual(problemsOf(readme(...beside), records(beside)), []);
  assert.match(problemsOf(readme('되는중'), () => null)[0], /모르는 상태/);
});
