// The trace worker as a Node thread, for tracer.test.ts: the engine's own
// `serveTraces`, its TypeScript run by Node as is (type stripping),
// extensionless imports found by a hook, with VTracer from node_modules
// (the very file the worker downloads) in place of the CDN's. A `hold`
// holds this thread as a trace of minutes does.

import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { dirname, join } from 'node:path';
import { parentPort } from 'node:worker_threads';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { serveTraces } = await import('../../src/trace-worker/serve.ts');
const { createVtracer } = await import('../../src/trace/vtracer.ts');

const require = createRequire(import.meta.url);
const bytes = new Uint8Array(
  readFileSync(
    join(
      dirname(require.resolve('@visioncortex/vtracer/package.json')),
      'pkg/vtracer_wasm_bg.wasm',
    ),
  ),
);

let vtracer = null;
const answer = serveTraces(
  (message) => parentPort.postMessage(message),
  async () => {
    vtracer ??= await createVtracer(bytes);
    return vtracer;
  },
);

parentPort.on('message', (message) => {
  void answer(message);
});
