// The LUT worker as a Node thread, for lut-reader.test.ts: the engine's own
// `serveLuts`, its TypeScript run by Node as is (type stripping),
// extensionless imports found by a hook.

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

const { serveLuts } = await import('../../src/lut-worker/serve.ts');
const answer = serveLuts((message, transfer) =>
  parentPort.postMessage(message, transfer),
);

parentPort.on('message', (message) => {
  void answer(message);
});
