// The development loop, held (docs/build/README.md, the user, 2026-12-23):
// plan → look into code and web → settle the plan (again while something is
// missing) → build → check against the plan (again while something is).
// Each item's record says how far it got; a state is allowed only when what
// comes before it is written down, at most three items go at once, and an item is
// done only when every criterion of its plan is checked off.
//
// `pnpm verify` and CI run this and its tests (check-build-loop.test.mjs).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The states an item goes through, in order; 기다림 (waiting on the person or a device) is beside them. */
export const STATES = ['대기', '기획', '조사', '확정', '개발', '검증', '끝'];
export const WAITING = '기다림';
const ACTIVE = STATES.slice(1, -1);
/** Items that touch none of each other's files, going at once (the user, 2026-12-23). */
const MOST_AT_ONCE = 3;

const at = (state) => STATES.indexOf(state);

/** The progress table: each item's id and state, in order. */
export function itemsOf(readme) {
  const table = readme.slice(readme.indexOf('## 진행표'));
  return [...table.matchAll(/^\| ([A-Z]-\d+) \|.*\| ([^|]+) \|[ \t]*$/gm)].map(
    ([, id, state]) => ({ id, state: state.trim() }),
  );
}

/** A record's section by its number, without the heading. */
function sectionOf(record, number) {
  const parts = record.split(/^## /m);
  return parts.find((part) => part.startsWith(`${number}. `)) ?? '';
}

/** The filled rows of a section's first table: arrays of cells. */
function rowsOf(section) {
  const lines = section.split('\n').filter((line) => line.startsWith('|'));
  return lines
    .slice(2)
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .filter((cells) => cells.some(Boolean));
}

const criteriaOf = (plan) => [...plan.matchAll(/^- \[([ x])\] \S/gm)];

/** The rounds of a table numbered in its first cell, the highest last. */
const lastRound = (rows) =>
  rows.reduce(
    (most, row) => (Number(row[0]) > Number(most?.[0] ?? 0) ? row : most),
    undefined,
  );

/** What an item's record is missing for its state. */
export function missingIn(id, state, record) {
  if (state === '대기') return [];
  if (record === null) return [`${id}: 상태가 ${state}인데 기록이 없음`];
  const missing = [];
  const need = (ok, what) => {
    if (!ok) missing.push(`${id} (${state}): ${what}`);
  };
  const said = record.match(/^- 상태: (\S+)/m)?.[1];
  need(said === state, `기록의 상태(${said})가 진행표와 다름`);
  const plan = sectionOf(record, 1);
  need(criteriaOf(plan).length > 0, '기획서에 완료 기준이 없음');
  if (state === WAITING) {
    const waits = record.match(/^- 기다리는 것: (.+)$/m)?.[1] ?? '없음';
    need(!waits.startsWith('없음'), '기다리는 것이 적혀 있지 않음');
    return missing;
  }
  if (at(state) >= at('확정')) {
    const found = sectionOf(record, 2);
    need(/https?:\/\//.test(found), '조사에 열어 본 웹 출처가 없음');
    need(
      /`[^`]*[\w-]+\.(?:ts|tsx|mjs|css|md|json)[^`]*`/.test(found),
      '조사에 코드의 자리(파일)가 없음',
    );
  }
  if (at(state) >= at('개발')) {
    const round = lastRound(rowsOf(sectionOf(record, 3)));
    need(
      round?.[1] === '0',
      '기획서를 확정한 회차(새로 나온 것 0)가 마지막에 없음',
    );
  }
  if (state === '끝') {
    need(
      criteriaOf(plan).every(([, mark]) => mark === 'x'),
      '확인하지 않은 완료 기준이 있음',
    );
    need(rowsOf(sectionOf(record, 4)).length > 0, '개발에 커밋이 없음');
    const checks = sectionOf(record, 5);
    const round = lastRound(rowsOf(checks));
    need(round?.at(-1) === '0', '고칠 것이 0인 검증 회차가 마지막에 없음');
    need(
      /\*\*나란히 놓고 보면\*\*\s+- \S/.test(checks),
      '가장 잘하는 제품과 견준 답이 없음',
    );
  }
  return missing;
}

/** Everything wrong: `records` gives an item's record, or null. */
export function problemsOf(readme, records) {
  const items = itemsOf(readme);
  const problems = [];
  if (!items.length) problems.push('진행표를 읽지 못함');
  for (const { id, state } of items) {
    if (state !== WAITING && at(state) < 0) {
      problems.push(`${id}: 모르는 상태 "${state}"`);
      continue;
    }
    problems.push(...missingIn(id, state, records(id)));
  }
  const active = items.filter(({ state }) => ACTIVE.includes(state));
  if (active.length > MOST_AT_ONCE) {
    problems.push(
      `한 번에 ${MOST_AT_ONCE}개까지: ${active.map(({ id }) => id).join(', ')}이(가) 함께 진행 중`,
    );
  }
  return problems;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function main() {
  const folder = join(root, 'docs/build');
  const readme = readFileSync(join(folder, 'README.md'), 'utf8');
  const recordOf = (id) => {
    const path = join(folder, 'items', `${id}.md`);
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  };
  const problems = problemsOf(readme, recordOf);
  const known = new Set(itemsOf(readme).map(({ id }) => id));
  for (const file of readdirSync(join(folder, 'items'))) {
    const id = file.replace(/\.md$/, '');
    if (!id.startsWith('_') && !known.has(id)) {
      problems.push(`${file}: 진행표에 없는 항목`);
    }
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  const items = itemsOf(readme);
  const done = items.filter(({ state }) => state === '끝').length;
  console.log(`개발 루프 확인: ${items.length}개 중 ${done}개 끝`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
