/// <reference types="node" />
import { createContext, runInContext } from 'node:vm';

import { describe, expect, test } from 'vitest';

import { loadsCode, WORKER } from '../src/lib/sandbox';

/** What the worker posts to the editor. */
type Posted = {
  type: string;
  id?: number;
  line?: string;
  value?: unknown;
  error?: string;
  logsLeftOut?: number;
};

/**
 * The worker's source run as a worker's global scope would run it (a
 * context of its own), a script started in it: what it posts, and a way to
 * answer it as the editor does.
 */
function startInWorker(code: string) {
  const posted: Posted[] = [];
  const listeners: ((event: unknown) => void)[] = [];
  const scope: Record<string, unknown> = {
    postMessage: (message: Posted) => posted.push(message),
    addEventListener: (_: string, listen: (event: unknown) => void) =>
      listeners.push(listen),
    setTimeout,
    setInterval,
  };
  scope.self = scope;
  const context = createContext(scope);
  runInContext(WORKER, context);
  const send = (data: unknown) => {
    for (const listen of listeners) listen({ isTrusted: true, data });
  };
  send({ type: 'start', code, methods: {} });
  return { posted, send };
}

const settle = () => new Promise((done) => setTimeout(done, 20));

/** A script run to its end in the worker: what it said when done. */
async function runInWorker(code: string) {
  const { posted } = startInWorker(code);
  await settle();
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

// RT-79: `run` is open at scope read, so what one script can make the
// editor hold is bounded in the worker, before anything is posted.
describe('what a script can ask of the editor', () => {
  test('its log is kept to a number of lines and a length each', async () => {
    const { posted } = startInWorker(
      "for (let i = 0; i < 10000; i++) console.log('x'.repeat(100000)); return 1;",
    );
    await settle();
    const lines = posted.filter((message) => message.type === 'log');
    expect(lines.length).toBeLessThanOrEqual(100);
    expect(
      Math.max(...lines.map((message) => message.line?.length ?? 0)),
    ).toBeLessThanOrEqual(1000);
    expect(posted.find((message) => message.type === 'done')).toMatchObject({
      value: 1,
      logsLeftOut: 10000 - lines.length,
    });
  });

  test('it waits for a few calls at a time, however many it makes', async () => {
    const { posted, send } = startInWorker(
      "return (await Promise.all(Array.from({ length: 50 }, (_, i) => photo.call('echo', { i })))).length;",
    );
    await settle();
    const calls = () => posted.filter((message) => message.type === 'call');
    expect(calls()).toHaveLength(8);
    // Each answer lets the next one go.
    for (let answered = 0; answered < 50; answered++) {
      const { id } = calls()[answered];
      send({ type: 'result', id, value: null });
      await settle();
      expect(calls()).toHaveLength(Math.min(50, answered + 9));
    }
    expect(posted.find((message) => message.type === 'done')).toMatchObject({
      value: 50,
    });
  });
});
