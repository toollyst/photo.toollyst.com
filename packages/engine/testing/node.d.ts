// The bit of Node the memory meter uses (memory.ts), without Node's types
// for the engine, whose code runs in browsers.

declare module 'node:v8' {
  export function setFlagsFromString(flags: string): void;
}

declare module 'node:vm' {
  export function runInNewContext(code: string): unknown;
}

/** Node's process, as far as the meter reads it. */
interface MeteredProcess {
  memoryUsage(): { arrayBuffers: number };
}
