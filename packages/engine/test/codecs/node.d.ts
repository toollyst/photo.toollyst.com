// The bit of Node the codec tests use, without Node's types in this package.
declare module 'node:zlib' {
  export function deflateSync(data: Uint8Array): Uint8Array;
  export function inflateSync(data: Uint8Array): Uint8Array;
}

// libtiff's tools, run on files the float TIFF test writes (float-tiff.test.ts).
declare module 'node:child_process' {
  export function execFileSync(
    file: string,
    args: string[],
    options?: { stdio?: 'ignore' },
  ): Uint8Array;
}

declare module 'node:fs' {
  export function appendFileSync(path: string, data: Uint8Array): void;
  export function mkdtempSync(prefix: string): string;
  export function readFileSync(path: string): Uint8Array;
  export function rmSync(
    path: string,
    options?: { recursive?: boolean; force?: boolean },
  ): void;
  export function writeFileSync(path: string, data: Uint8Array): void;
}

declare module 'node:os' {
  export function tmpdir(): string;
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
}

declare module 'node:crypto' {
  export function createHash(name: string): {
    update(data: Uint8Array): void;
    digest(encoding: 'hex'): string;
  };
}

/** What a test run by hand is told (foreign-readers.test.ts). */
declare const process: { env: Record<string, string | undefined> };
