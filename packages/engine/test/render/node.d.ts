// What the WGSL names test reads of Node (the engine's own sources),
// without Node's types for the whole engine, whose code runs in browsers.

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function readdirSync(
    path: string,
    options: { withFileTypes: true },
  ): { name: string; isDirectory(): boolean }[];
}

declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}

declare module 'node:path' {
  export function relative(from: string, to: string): string;
}

interface ImportMeta {
  /** The folder of this file (Node 20.11 and later). */
  dirname: string;
}

// The file workers as Node threads (files.test.ts).
declare module 'node:worker_threads' {
  export class Worker {
    constructor(url: URL);
    postMessage(message: unknown, transfer?: Transferable[]): void;
    on(event: 'message', listener: (data: unknown) => void): void;
    on(event: 'error', listener: (error: Error) => void): void;
    terminate(): Promise<number>;
  }
}
