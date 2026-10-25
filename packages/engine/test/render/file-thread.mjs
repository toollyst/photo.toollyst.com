// A file worker as a Node thread, for the tests and the speed measure
// (files.test.ts): the engine's own `serveFiles`, its TypeScript run by
// Node as is (type stripping), extensionless imports found by a hook.
// `{ type: 'crash' }` makes the next band it deflates kill the thread, as
// running out of memory would.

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

const { serveFiles } = await import('../../src/file-worker/serve.ts');

let crash = false;
const beforeDeflate = () => {
  if (!crash) return;
  // Uncaught: the thread dies before it answers.
  queueMicrotask(() => {
    throw new Error('The thread ran out of memory.');
  });
};

parentPort.on('message', (message) => {
  if (message.type === 'port') serveFiles(message.port, beforeDeflate);
  if (message.type === 'crash') crash = true;
  if (message.type === 'ready') parentPort.postMessage({ type: 'ready' });
});
