// node compare.mjs <a.json> <b.json> [kinds to leave out, by comma]
import { readFileSync } from 'node:fs';
const [, , a, b, out = ''] = process.argv;
const read = (file) => JSON.parse(readFileSync(file, 'utf8')).cases;
const others = new Map(read(b).map((each) => [each.name, each]));
let same = 0;
let failed = 0;
for (const each of read(a)) {
  if (out.split(',').includes(each.kind)) continue;
  const other = others.get(each.name);
  if (each.error || other?.error) {
    failed++;
    console.log('ERROR', each.name, each.error, other?.error);
  }
  const apart = ['settings', 'input', 'passthrough', 'golden'].filter(
    (key) => JSON.stringify(each[key]) !== JSON.stringify(other?.[key]),
  );
  if (apart.length) console.log('APART', each.name, other ? apart.join(' ') : 'missing');
  else same++;
}
console.log(`${same} the same, ${failed} with an error`);
