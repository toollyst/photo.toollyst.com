// node patch.mjs <checkout>: the recording keeps each picture's hash and one
// cell of "text" whole, and records only the kinds in G3_ONLY when given.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
function replace(path, from, to) {
  const file = join(root, path);
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`${path} has no "${from}".`);
  writeFileSync(file, text.replace(from, to));
}
const made = 'else entry.golden = goldenOf(bytes, made.width, made.height);';
replace(
  'packages/engine/src/render/bench-gates.ts',
  made,
  `${made}
      Object.assign(entry, { hash: bytesHash(bytes) });
      if (each.name === 'text') {
        const cell: number[] = [];
        for (let y = 768; y < 832; y++)
          for (let i = (y * 1536 + 1248) * 4; i < (y * 1536 + 1344) * 4; i++)
            cell.push(bytes[i]);
        Object.assign(entry, { cell });
      }`,
);
const spec = 'apps/web/test-e2e/engine/gpu-golden.spec.ts';
const { cases } = JSON.parse(
  readFileSync(join(root, 'apps/web/test-e2e/engine/goldens/g3/layers.json')),
);
const others = [...new Set(cases.map((each) => each.kind))].filter(
  (kind) => kind !== 'text',
);
replace(
  spec,
  'skip: Object.keys(OLD_IS_WRONG),',
  `skip: [...Object.keys(OLD_IS_WRONG), ...(process.env.G3_ONLY ? ${JSON.stringify(others)} : [])],`,
);
// No model runs in these cases: their files need not be kept.
replace(spec, 'await startWithModels(page);', 'await start(page);');
