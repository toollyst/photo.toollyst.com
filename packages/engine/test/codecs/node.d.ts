// The bit of Node the codec tests use, without Node's types in this package.
declare module 'node:zlib' {
  export function deflateSync(data: Uint8Array): Uint8Array;
  export function inflateSync(data: Uint8Array): Uint8Array;
}
