import type { JsonValue } from '@photo/director-mcp';
import type { RunDeps, SandboxOutcome } from '@photo/director-tools';

/*
 * Where an agent's script runs (the `run` tool): a worker made for the run
 * and ended with it. Before the script starts, the worker takes away what
 * reaches outside it (network, storage, other workers and channels) and
 * every way to make code from a string, so the script's own words are all
 * it runs; `import` in them is refused before it starts. It reaches the
 * editor only by the calls it sends here, one message each. A script that
 * runs past its time is stopped whatever it is doing (terminate).
 */

/**
 * What one script may make the editor hold (RT-79: `run` is open at scope
 * read): the lines of its log kept and the length of each (the `run` tool
 * shows fewer, shorter ones), and the calls the editor works on at once.
 * The worker keeps to them before it posts; the editor checks them again.
 */
const LOG_LINES = 100;
const LOG_LINE = 1000;
const IN_FLIGHT = 8;

/**
 * The worker, as source: no bundling, nothing imported. It must not use
 * template literals (it is one itself); the limits above come in through
 * `${}`. All of it is in a function, so a
 * script (made in the worker's global scope) sees none of its names: not
 * the AsyncFunction it was made with, nor the way to post or to listen.
 */
export const WORKER = `
(() => {
'use strict';
const post = self.postMessage.bind(self);
const listen = self.addEventListener.bind(self);
const json = (value) => JSON.parse(JSON.stringify(value === undefined ? null : value));
// What one script may make the editor hold: so many lines, so long each;
// the rest is only counted.
const LOG_LINES = ${LOG_LINES};
const LOG_LINE = ${LOG_LINE};
let logged = 0;
let leftOut = 0;
const say = (...values) => {
  if (logged >= LOG_LINES) { leftOut++; return; }
  logged++;
  post({ type: 'log', line: values.map((value) => {
    if (typeof value === 'string') return value.slice(0, LOG_LINE);
    if (value instanceof Error) return value.name + ': ' + value.message;
    try { return JSON.stringify(value); } catch { return String(value); }
  }).join(' ').slice(0, LOG_LINE) });
};
const finish = (outcome) =>
  post(leftOut ? Object.assign(outcome, { logsLeftOut: leftOut }) : outcome);
// Calls the editor works on at once; the rest wait here, in the worker.
const IN_FLIGHT = ${IN_FLIGHT};
const waiting = new Map();
const queued = [];
let next = 0;
const send = () => {
  while (waiting.size < IN_FLIGHT && queued.length) {
    const { tool, args, resolve, reject } = queued.shift();
    const id = ++next;
    const done = (settle) => (value) => {
      waiting.delete(id);
      settle(value);
      send();
    };
    waiting.set(id, { resolve: done(resolve), reject: done(reject) });
    try {
      post({ type: 'call', id, tool, args: json(args === undefined ? {} : args) });
    } catch (error) {
      waiting.delete(id);
      reject(new Error('The arguments of ' + tool + ' are not JSON.'));
    }
  }
};
const call = (tool, args) => new Promise((resolve, reject) => {
  queued.push({ tool, args, resolve, reject });
  send();
});
const AsyncFunction = (async () => {}).constructor;
const shut = () => {
  const gone = { value: undefined, writable: false, configurable: false };
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream',
    'EventSource', 'WebTransport', 'importScripts', 'indexedDB', 'caches',
    'Worker', 'SharedWorker', 'BroadcastChannel', 'MessageChannel',
    'navigator', 'location', 'eval', 'Function', 'postMessage', 'close']) {
    // On the global and on its prototypes, where the worker's own live.
    for (let scope = self; scope && scope !== Object.prototype; scope = Object.getPrototypeOf(scope)) {
      if (scope !== self && !Object.prototype.hasOwnProperty.call(scope, name)) continue;
      try { Object.defineProperty(scope, name, gone); } catch {}
    }
  }
  const refuse = function () { throw new Error('Scripts cannot make code from strings.'); };
  for (const made of [function () {}, async function () {}, function* () {}, async function* () {}]) {
    try { Object.defineProperty(Object.getPrototypeOf(made), 'constructor', { value: refuse, writable: false, configurable: false }); } catch {}
  }
  for (const name of ['setTimeout', 'setInterval']) {
    const timer = self[name];
    Object.defineProperty(self, name, { value: (handler, ...rest) => {
      if (typeof handler !== 'function') refuse();
      return timer.call(self, handler, ...rest);
    }, writable: false, configurable: false });
  }
};
let started = false;
listen('message', async (event) => {
  // Only what the editor sent: a script's own dispatchEvent is not trusted.
  if (!event.isTrusted) return;
  const message = event.data;
  if (message.type === 'result' || message.type === 'failure') {
    const pending = waiting.get(message.id);
    waiting.delete(message.id);
    if (!pending) return;
    if (message.type === 'result') pending.resolve(message.value);
    else pending.reject(new Error(message.reason));
    return;
  }
  // One script a worker: the code is made before the worker is shut.
  if (message.type !== 'start' || started) return;
  started = true;
  const photo = { call: (tool, args) => call(tool, args) };
  for (const [method, tool] of Object.entries(message.methods)) {
    photo[method] = (args) => call(tool, args);
  }
  Object.freeze(photo);
  const console = Object.freeze({ log: say, info: say, warn: say, error: say, debug: say });
  let script;
  try {
    script = new AsyncFunction('photo', 'console', message.code);
  } catch (error) {
    post({ type: 'done', error: String(error && error.message || error) });
    return;
  }
  shut();
  try {
    const value = await script(photo, console);
    let out;
    try { out = value === undefined ? undefined : json(value); }
    catch { throw new Error('The script returned something that is not JSON.'); }
    finish({ type: 'done', value: out });
  } catch (error) {
    finish({ type: 'done', error: error instanceof Error ? error.message : String(error) });
  }
});
})();
`;

/**
 * Dynamic `import()` (or `import.meta`) would load code from anywhere: the
 * one way a script's own words reach out. Comments (block, line, and the
 * HTML-like `<!--` and `-->` scripts still take) and strings can hide where
 * the keyword is, so the word is refused everywhere but where it can't be
 * the keyword: quoted alone (`'import'`, an action's name) or a property
 * (`.import`, not a spread's `...import`). A keyword can't be written escaped, and code can't be made
 * from strings.
 */
const QUOTED = /^(['"`])import\1$/;

/** Whether a script would load code: the word `import` where it could be the keyword. */
export const loadsCode = (code: string) => {
  for (const found of code.matchAll(/(?<![\w$])import(?![\w$])/g)) {
    const at = found.index;
    // A property, but not after a spread (`...import(…)` is the keyword).
    if (code[at - 1] === '.' && code[at - 2] !== '.') continue;
    if (QUOTED.test(code.slice(at - 1, at + 7))) continue;
    return true;
  }
  return false;
};

/** Runs a script in a worker of its own, without network, as the `run` tool asks. */
export const workerSandbox: RunDeps['sandbox'] = (job) =>
  new Promise<SandboxOutcome>((resolve) => {
    const logs: string[] = [];
    if (loadsCode(job.code)) {
      resolve({
        logs,
        error:
          "Scripts cannot import: they reach nothing but `photo` and `console`. The word import may be written only as a quoted 'import' (an action) or after a dot.",
      });
      return;
    }
    const url = URL.createObjectURL(
      new Blob([WORKER], { type: 'text/javascript' }),
    );
    const worker = new Worker(url, { name: 'agent script' });
    URL.revokeObjectURL(url);
    let ended = false;
    let leftOut = 0;
    let inFlight = 0;
    const end = (outcome: Omit<SandboxOutcome, 'logs'>) => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      worker.terminate();
      resolve({
        logs,
        ...outcome,
        ...(leftOut ? { logsLeftOut: leftOut } : {}),
      });
    };
    const timer = setTimeout(
      () =>
        end({
          error: 'The script did not finish in time.',
          timedOut: true,
        }),
      job.timeoutMs,
    );
    worker.addEventListener('error', (event) => {
      event.preventDefault();
      end({ error: event.message || 'The script could not run.' });
    });
    worker.addEventListener(
      'message',
      (
        event: MessageEvent<
          | { type: 'log'; line: string }
          | { type: 'call'; id: number; tool: string; args: JsonValue }
          | {
              type: 'done';
              value?: JsonValue;
              error?: string;
              logsLeftOut?: number;
            }
        >,
      ) => {
        const message = event.data;
        if (ended) return;
        switch (message.type) {
          case 'log':
            if (logs.length < LOG_LINES) {
              logs.push(String(message.line).slice(0, LOG_LINE));
            } else leftOut++;
            return;
          case 'call': {
            const answer = (reply: object) => {
              if (!ended) {
                worker.postMessage({ ...reply, id: message.id });
              }
            };
            if (inFlight >= IN_FLIGHT) {
              answer({ type: 'failure', reason: 'Too many calls at once.' });
              return;
            }
            inFlight++;
            job
              .call(message.tool, message.args)
              .then(
                (value) => answer({ type: 'result', value }),
                (error: unknown) =>
                  answer({
                    type: 'failure',
                    reason:
                      error instanceof Error ? error.message : String(error),
                  }),
              )
              .finally(() => inFlight--);
            return;
          }
          case 'done': {
            leftOut += Math.max(0, Number(message.logsLeftOut) || 0);
            end(
              message.error === undefined
                ? message.value === undefined
                  ? {}
                  : { value: message.value }
                : { error: message.error },
            );
          }
        }
      },
    );
    worker.postMessage({
      type: 'start',
      code: job.code,
      methods: job.methods,
    });
  });
