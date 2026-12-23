// Makes `src/stack/align.wat` into the base64 in `src/stack/align-wasm.ts`:
//   node packages/engine/scripts/build-align-wasm.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import wabt from 'wabt';

const at = (name) => new URL(`../src/stack/${name}`, import.meta.url);
const { parseWat } = await wabt();
const module = parseWat('align.wat', readFileSync(at('align.wat'), 'utf8'), {
  simd: true,
});
module.resolveNames();
module.validate({ simd: true });
const base64 = Buffer.from(module.toBinary({}).buffer).toString('base64');
const file = at('align-wasm.ts');
const before = readFileSync(file, 'utf8');
const made = /(ALIGN_WASM =\s*')[^']*'/;
if (!made.test(before)) throw new Error('No ALIGN_WASM to write.');
writeFileSync(
  file,
  before.replace(made, (_, start) => `${start}${base64}'`),
);
