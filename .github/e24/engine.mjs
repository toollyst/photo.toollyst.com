// The engine's source with the switch E-24 times it by, in a folder of its
// own: `fillTurn.apart`, a pass for each of a fill's kernels but the
// match's, as the build before had (4298982c). Never in the engine itself.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const root = new URL('../../', import.meta.url).pathname;
const store = `${root}node_modules/.pnpm/`;
const esbuild = readdirSync(store).find((name) => name.startsWith('esbuild@'));

/** Each of `edits` (from, to) made in a file, its one place found. */
function edited(file, edits) {
  let code = readFileSync(file, 'utf8');
  for (const [from, to] of edits) {
    if (code.split(from).length !== 2) {
      throw new Error(`${file}: not once: ${from}`);
    }
    code = code.replace(from, () => to);
  }
  writeFileSync(file, code);
}

/** `entry` bundled over the engine with the switch in it. */
export function bundled(entry, more = {}) {
  const out = mkdtempSync(join(tmpdir(), 'e24-'));
  const engine = join(out, 'engine');
  cpSync(`${root}packages/engine/src`, engine, { recursive: true });
  edited(join(engine, 'render/gpu/patch-match.ts'), [
    [
      'const holePipelines = new WeakMap',
      'export const fillTurn = { apart: false };\n\nconst holePipelines = new WeakMap',
    ],
    [
      "    this.pass ??= this.encoder.beginComputePass({ label: 'fill' });",
      "    const alone = fillTurn.apart && !(name in MATCH_SHADERS);\n    if (alone) this.endPass();\n    this.pass ??= this.encoder.beginComputePass({ label: 'fill' });",
    ],
    [
      "      Math.ceil(height / WORKGROUP),\n    );\n  }\n\n  /** Ends the kernels' pass",
      "      Math.ceil(height / WORKGROUP),\n    );\n    if (alone) this.endPass();\n  }\n\n  /** Ends the kernels' pass",
    ],
    ...(more['render/gpu/patch-match.ts'] ?? []),
  ]);
  const bench = join(engine, 'render/bench-performance.ts');
  writeFileSync(
    bench,
    `${readFileSync(bench, 'utf8')}\nexport { forgetRun, layerOf, onGpu, shotsAmong, workOf };\n`,
  );
  const file = join(out, 'page.js');
  execFileSync(
    `${store}${esbuild}/node_modules/esbuild/bin/esbuild`,
    [
      entry,
      '--bundle',
      '--format=esm',
      `--alias:engine=${engine}`,
      `--outfile=${file}`,
      '--log-level=error',
      '--define:process.env.NODE_ENV="production"',
    ],
    {
      env: { ...process.env, NODE_PATH: `${root}packages/engine/node_modules` },
    },
  );
  return readFileSync(file);
}
