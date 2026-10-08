// What the trace test reads of Node (VTracer's file in node_modules),
// without Node's types for the whole engine, whose code runs in browsers.

declare module 'node:fs' {
  export function readFileSync(path: string): Uint8Array;
}

declare module 'node:module' {
  export function createRequire(url: string): { resolve(id: string): string };
}

declare module 'node:path' {
  export function dirname(path: string): string;
  export function join(...parts: string[]): string;
}
