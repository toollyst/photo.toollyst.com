/// <reference types="node" />
import { createContext, runInContext } from 'node:vm';

import { describe, expect, test } from 'vitest';

import { loadsCode, WORKER } from '../src/lib/sandbox';

/**
 * The worker's source run as a worker's global scope would run it (a
 * context of its own), a script started in it; what it posted.
 */
async function runInWorker(code: string) {
  const posted: { type: string; value?: unknown; error?: string }[] = [];
  const listeners: ((event: unknown) => void)[] = [];
  const scope: Record<string, unknown> = {
    postMessage: (message: (typeof posted)[number]) => posted.push(message),
    addEventListener: (_: string, listen: (event: unknown) => void) =>
      listeners.push(listen),
    setTimeout,
    setInterval,
  };
  scope.self = scope;
  const context = createContext(scope);
  runInContext(WORKER, context);
  for (const listen of listeners) {
    listen({
      isTrusted: true,
      data: { type: 'start', code, methods: {} },
    });
  }
  await new Promise((done) => setTimeout(done, 20));
  return posted.find((message) => message.type === 'done');
}

describe('what a script may not do', () => {
  test('loads code with import(), in any spacing, or reads import.meta', () => {
    for (const code of [
      "await import('https://example.com/x.js')",
      'await import ("x")',
      'await import /* c */ ("x")',
      'await import // c\n("x")',
      'return import.meta.url',
      'const f = () => import(`x`)',
      // HTML-like comments hide it from a reader that knows only /* and //.
      'await import <!-- x\n("x")',
      'await import\n--> x\n("x")',
      // A string or a comment that seems to wrap it, with the code around.
      "const a = /'/; await import('x'); const b = /'/",
      "await import('x') // 'import'",
      "'a'; await import('x')",
      'await import("import")',
      // A spread, not a property.
      "return [...import('x')]",
    ]) {
      expect(loadsCode(code), code).toBe(true);
    }
  });

  test('names an import as a tool’s action, a property or in a longer word', () => {
    for (const code of [
      'await photo.variables({ action: "import", text: sheet })',
      "await photo.variables({ action: 'import' })",
      'await photo.importPhotos({ files })',
      'const imported = 3; return imported;',
      'return photo.import',
    ]) {
      expect(loadsCode(code), code).toBe(false);
    }
  });

  test('refuses the word in words or comments too, where it might hide the keyword', () => {
    for (const code of [
      "console.log('import the sheet first')",
      '// we import nothing\nreturn 1;',
    ]) {
      expect(loadsCode(code), code).toBe(true);
    }
  });
});

describe('the worker a script runs in', () => {
  test('keeps its own names from the script', async () => {
    expect(
      await runInWorker(
        'return [typeof AsyncFunction, typeof post, typeof listen, typeof call, typeof waiting, typeof started]',
      ),
    ).toEqual({
      type: 'done',
      value: Array(6).fill('undefined'),
    });
  });

  test('makes no code from a string, however it is spelled', async () => {
    const done = await runInWorker(
      'return await (async () => {}).constructor("return 1")()',
    );
    expect(done?.error).toMatch('cannot make code from strings');
  });
});
