// What bench/refine-edge told in several runs as one table: each value run
// by run, and the middle one beside docs/build/items/S-22.md's limit
// ("손이 끊기지 않음", "놓은 뒤와 메모리").
//   node scripts/s22-speed.mjs run-1.log run-2.log run-3.log
import { readFileSync } from 'node:fs';

/**
 * What a line tells, by its words: each number's name, and its limit. `ever`
 * is a limit no run may pass; the others are the middle run's.
 */
const TOLD = [
  {
    says: / moves, median [\d.]+ ms, p95 ([\d.]+) ms, longest task ([\d.]+) ms/,
    numbers: [
      { name: 'window, p95 of a move', most: 16 },
      { name: 'window, longest task', most: 50, ever: true },
    ],
  },
  {
    says: /: shown after a move, .* p95 ([\d.]+) ms, most (\d+) ms/,
    numbers: [{ name: 'shown, p95', most: 100 }, { name: 'shown, latest' }],
  },
  {
    says: /: the whole of it after (\d+) ms/,
    numbers: [{ name: 'let go until the whole' }],
  },
  {
    says: /(?: found| evened out| worked out|on 101 MP): (\d+) ms$/,
    numbers: [{ name: 'took' }],
  },
  {
    says: /memory: (\d+) MB more at most/,
    numbers: [{ name: 'MB more at most', most: 500 }],
  },
  {
    says: /another photo: .* p95 (\d+), most (\d+) ms/,
    numbers: [{ name: 'answered, p95', most: 100 }, { name: 'latest' }],
  },
];

/** The limits of single things. */
const LIMITS = {
  'Radius, fitted — let go until the whole': 1000,
  'Radius, at 100% — let go until the whole': 1000,
  'a stroke more, fitted — let go until the whole': 1000,
  'a stroke more, at 100% — let go until the whole': 1000,
  '20 strokes found — took': 3000,
  '20 strokes found again, evened out — took': 3000,
  'radius 250 on 101 MP — took': 3000,
};

function read(file) {
  const told = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const said = /S-22 (.*?)\s*$/.exec(line)?.[1];
    if (!said) continue;
    for (const { says, numbers } of TOLD) {
      const found = says.exec(said);
      if (!found) continue;
      for (const [i, { name, ...limit }] of numbers.entries()) {
        const what = `${said.slice(0, said.indexOf(':'))} — ${name}`;
        const most = limit.most ?? LIMITS[what];
        told.set(what, { ...limit, most, value: Number(found[i + 1]) });
      }
      break;
    }
  }
  return told;
}

const runs = process.argv.slice(2).map(read);
const all = new Map(runs.flatMap((told) => [...told]));
if (!all.size) {
  console.error('Nothing was measured in what was given.');
  process.exit(1);
}
const over = [];
console.log(
  `| What | ${runs.map((_, i) => `Run ${i + 1}`).join(' | ')} | Middle | Limit |`,
);
console.log(`| --- |${' --- |'.repeat(runs.length + 2)}`);
for (const [what, { most, ever }] of all) {
  const values = runs.map((told) => told.get(what)?.value);
  const there = values.filter((v) => v !== undefined).sort((a, b) => a - b);
  const middle = there[Math.floor(there.length / 2)];
  const judged = ever ? there.at(-1) : middle;
  const isOver = most !== undefined && judged >= most;
  if (isOver) over.push(what);
  console.log(
    `| ${what} | ${values.map((v) => v ?? '–').join(' | ')} | ${isOver ? `**${judged}**` : judged}${there.length < runs.length ? ` (of ${there.length})` : ''} | ${most ?? ''} |`,
  );
}
console.log(
  over.length
    ? `\nOver the limit: ${over.join('; ')}.`
    : '\nNothing is over its limit.',
);
