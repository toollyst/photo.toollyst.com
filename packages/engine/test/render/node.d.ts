// What the WGSL names test reads of Node (the engine's own sources),
// without Node's types for the whole engine, whose code runs in browsers.

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function readdirSync(
    path: string,
    options: { withFileTypes: true },
  ): { name: string; isDirectory(): boolean }[];
}

declare module 'node:path' {
  export function relative(from: string, to: string): string;
}

interface ImportMeta {
  /** The folder of this file (Node 20.11 and later). */
  dirname: string;
}
