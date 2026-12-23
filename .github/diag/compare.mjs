// node compare.mjs <a.json> <b.json>: the text cases of two recordings, their
// whole pictures by hash, and the pixels apart in the cell kept whole.
import { readFileSync } from 'node:fs';

const [, , a, b] = process.argv;
const read = (file) =>
  new Map(
    JSON.parse(readFileSync(file, 'utf8')).cases.map((each) => [
      each.name,
      each,
    ]),
  );
const [first, second] = [read(a), read(b)];
for (const name of ['text', 'text at half']) {
  const one = first.get(name);
  const two = second.get(name);
  const golden = JSON.stringify(one.golden) === JSON.stringify(two.golden);
  console.log(
    `${name}: hash ${one.hash} ${two.hash}, golden ${golden ? 'the same' : 'APART'}`,
  );
  if (!one.cell || !two.cell) continue;
  for (let i = 0; i < one.cell.length; i++) {
    if (one.cell[i] !== two.cell[i]) {
      const p = i >> 2;
      console.log(
        `  x ${1248 + (p % 96)} y ${768 + Math.floor(p / 96)} channel ${i % 4}: ${one.cell[i]} ${two.cell[i]}`,
      );
    }
  }
}
