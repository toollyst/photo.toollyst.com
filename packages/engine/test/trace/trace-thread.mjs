// The trace worker as a Node thread, for tracer.test.ts: the engine's own
// `serveTraces`, its TypeScript run by Node as is (type stripping),
// extensionless imports found by a hook. A `hold` holds this thread as a
// long trace does.

import { registerHooks } from 'node:module';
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

const answer = serveTraces((message) => parentPort.postMessage(message));

parentPort.on('message', answer);
