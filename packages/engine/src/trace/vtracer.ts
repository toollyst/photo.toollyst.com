import { sha256 } from '../models/fetch';
import type { VtracerOptions } from './settings';

/*
 * Worker only. VTracer 1.0.0-alpha.4 (visioncortex, MIT OR Apache-2.0),
 * its WebAssembly from jsDelivr, pinned and checked by its SHA-256. The npm
 * package's glue loads the file with Node's `fs`, so the glue below is that
 * wasm-bindgen glue made to run from bytes (in a worker, and in Node for the
 * tests): the same imports, by the same names, as the file asks for.
 *
 * The glue is adapted from @visioncortex/vtracer's `pkg/vtracer_wasm.js`:
 * Copyright (c) visioncortex. Licensed under the MIT License
 * (https://github.com/visioncortex/vtracer/blob/master/LICENSE).
 */

export const VTRACER_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@visioncortex/vtracer@1.0.0-alpha.4/pkg/vtracer_wasm_bg.wasm';
export const VTRACER_WASM_SHA256 =
  '63716b70497b7468ef97545b50f5f34b8bbb7acde2d7b00deb4eb40781446d45';

export type Vtracer = {
  /** RGBA pixels (`width × height × 4` bytes) traced into an SVG file's text. */
  vectorize(
    rgba: Uint8Array,
    width: number,
    height: number,
    options: VtracerOptions,
  ): string;
};

type Exports = {
  memory: WebAssembly.Memory;
  vectorize_rgba(
    ptr: number,
    len: number,
    width: number,
    height: number,
    options: unknown,
  ): [number, number, number, number];
  __wbindgen_malloc(size: number, align: number): number;
  __wbindgen_exn_store(index: number): void;
  __externref_table_alloc(): number;
  __wbindgen_externrefs: WebAssembly.Table;
  __externref_table_dealloc(index: number): void;
  __wbindgen_free(ptr: number, len: number, align: number): void;
  __wbindgen_start(): void;
};

type Iterator = { next(): unknown; done: boolean; value: unknown };

// biome-ignore lint/suspicious/noDoubleEquals: wasm-bindgen asks for JavaScript's loose equality.
const looseEqual = (a: unknown, b: unknown) => a == b;

/** A value as words, for VTracer's errors about its options. */
function described(value: unknown): string {
  if (typeof value === 'string') return `"${value}"`;
  if (typeof value !== 'object' || value === null) return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/** VTracer, made from its WebAssembly file's bytes. */
export async function createVtracer(bytes: BufferSource): Promise<Vtracer> {
  let wasm: Exports;
  let u8: Uint8Array | null = null;
  let view: DataView | null = null;
  let passed = 0;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });

  // Views of the memory, made again when it grows.
  const memory = () => {
    if (!u8 || u8.buffer !== wasm.memory.buffer) {
      u8 = new Uint8Array(wasm.memory.buffer);
    }
    return u8;
  };
  const data = () => {
    if (!view || view.buffer !== wasm.memory.buffer) {
      view = new DataView(wasm.memory.buffer);
    }
    return view;
  };
  const text = (ptr: number, len: number) =>
    decoder.decode(memory().subarray(ptr >>> 0, (ptr >>> 0) + len));
  const passBytes = (bytes: Uint8Array) => {
    const ptr = wasm.__wbindgen_malloc(bytes.length, 1) >>> 0;
    memory().set(bytes, ptr);
    passed = bytes.length;
    return ptr;
  };
  /** A string handed to the wasm through the pointer pair at `at`. */
  const returnString = (at: number, value: string) => {
    const ptr = passBytes(encoder.encode(value));
    data().setInt32(at + 4, passed, true);
    data().setInt32(at, ptr, true);
  };
  const keep = (value: unknown) => {
    const index = wasm.__externref_table_alloc();
    wasm.__wbindgen_externrefs.set(index, value);
    return index;
  };
  const take = (index: number) => {
    const value = wasm.__wbindgen_externrefs.get(index);
    wasm.__externref_table_dealloc(index);
    return value;
  };
  /** A call that may throw: the error goes to the wasm, as wasm-bindgen's `handleError`. */
  const guarded =
    <A extends unknown[]>(call: (...args: A) => unknown) =>
    (...args: A) => {
      try {
        return call(...args);
      } catch (error) {
        wasm.__wbindgen_exn_store(keep(error));
      }
    };

  const imports = {
    __wbg_Error_92b29b0548f8b746: (ptr: number, len: number) =>
      Error(text(ptr, len)),
    __wbg_Number_9a4e0ecb0fa16705: (value: unknown) => Number(value),
    __wbg_String_8564e559799eccda: (at: number, value: unknown) =>
      returnString(at, String(value)),
    __wbg___wbindgen_bigint_get_as_i64_d968e41184ae354f: (
      at: number,
      value: unknown,
    ) => {
      const big = typeof value === 'bigint' ? value : undefined;
      data().setBigInt64(at + 8, big ?? BigInt(0), true);
      data().setInt32(at, big === undefined ? 0 : 1, true);
    },
    __wbg___wbindgen_boolean_get_fa956cfa2d1bd751: (value: unknown) =>
      typeof value === 'boolean' ? (value ? 1 : 0) : 0xffffff,
    __wbg___wbindgen_debug_string_c25d447a39f5578f: (
      at: number,
      value: unknown,
    ) => returnString(at, described(value)),
    __wbg___wbindgen_in_aca499c5de7ff5e5: (key: PropertyKey, value: object) =>
      key in value,
    __wbg___wbindgen_is_bigint_2f76dc55065b4273: (value: unknown) =>
      typeof value === 'bigint',
    __wbg___wbindgen_is_function_1ff95bcc5517c252: (value: unknown) =>
      typeof value === 'function',
    __wbg___wbindgen_is_null_ea9085d691f535d3: (value: unknown) =>
      value === null,
    __wbg___wbindgen_is_object_a27215656b807791: (value: unknown) =>
      typeof value === 'object' && value !== null,
    __wbg___wbindgen_is_undefined_c05833b95a3cf397: (value: unknown) =>
      value === undefined,
    __wbg___wbindgen_jsval_eq_e659fcf7b0e32763: (a: unknown, b: unknown) =>
      a === b,
    __wbg___wbindgen_jsval_loose_eq_db4c3b15f63fc170: looseEqual,
    __wbg___wbindgen_number_get_394265ed1e1b84ee: (
      at: number,
      value: unknown,
    ) => {
      const n = typeof value === 'number' ? value : undefined;
      data().setFloat64(at + 8, n ?? 0, true);
      data().setInt32(at, n === undefined ? 0 : 1, true);
    },
    __wbg___wbindgen_string_get_b0ca35b86a603356: (
      at: number,
      value: unknown,
    ) => {
      if (typeof value === 'string') {
        returnString(at, value);
        return;
      }
      data().setInt32(at + 4, 0, true);
      data().setInt32(at, 0, true);
    },
    __wbg___wbindgen_throw_344f42d3211c4765: (ptr: number, len: number) => {
      throw new Error(text(ptr, len));
    },
    __wbg_call_8a2dd23819f8a60a: guarded(
      (call: (this: unknown) => unknown, self: unknown) => call.call(self),
    ),
    __wbg_done_89b2b13e91a60321: (value: Iterator) => value.done,
    __wbg_get_c7eb1f358a7654df: guarded((target: object, key: PropertyKey) =>
      Reflect.get(target, key),
    ),
    __wbg_get_unchecked_6e0ad6d2a41b06f6: (list: unknown[], index: number) =>
      list[index >>> 0],
    __wbg_get_with_ref_key_6412cf3094599694: (
      target: Record<PropertyKey, unknown>,
      key: PropertyKey,
    ) => target[key],
    __wbg_instanceof_ArrayBuffer_4480b9e0068a8adb: (value: unknown) =>
      value instanceof ArrayBuffer,
    __wbg_instanceof_Uint8Array_309b927aaf7a3fc7: (value: unknown) =>
      value instanceof Uint8Array,
    __wbg_isArray_0677c962b281d01a: (value: unknown) => Array.isArray(value),
    __wbg_isSafeInteger_04f36e4056f1b851: (value: unknown) =>
      Number.isSafeInteger(value),
    __wbg_iterator_6f722e4a93058b71: () => Symbol.iterator,
    __wbg_length_1f0964f4a5e2c6d8: (value: { length: number }) => value.length,
    __wbg_length_370319915dc99107: (value: { length: number }) => value.length,
    __wbg_new_cd45aabdf6073e84: (value: ArrayBuffer) => new Uint8Array(value),
    __wbg_next_6dbf2c0ac8cde20f: (value: Iterator) => value.next,
    __wbg_next_71f2aa1cb3d1e37e: guarded((value: Iterator) => value.next()),
    __wbg_prototypesetcall_4770620bbe4688a0: (
      ptr: number,
      len: number,
      from: Uint8Array,
    ) => {
      memory()
        .subarray(ptr >>> 0, (ptr >>> 0) + len)
        .set(from);
    },
    __wbg_value_a5d5488a9589444a: (value: Iterator) => value.value,
    __wbindgen_cast_0000000000000001: (ptr: number, len: number) =>
      text(ptr, len),
    __wbindgen_cast_0000000000000002: (value: bigint) =>
      BigInt.asUintN(64, value),
    __wbindgen_init_externref_table: () => {
      const table = wasm.__wbindgen_externrefs;
      const offset = table.grow(4);
      table.set(0, undefined);
      table.set(offset, undefined);
      table.set(offset + 1, null);
      table.set(offset + 2, true);
      table.set(offset + 3, false);
    },
  };

  const { instance } = await WebAssembly.instantiate(bytes, {
    './vtracer_wasm_bg.js': imports,
  } as unknown as WebAssembly.Imports);
  wasm = instance.exports as unknown as Exports;
  wasm.__wbindgen_start();

  return {
    vectorize(rgba, width, height, options) {
      const ptr = passBytes(rgba);
      const [out, len, error, failed] = wasm.vectorize_rgba(
        ptr,
        passed,
        width,
        height,
        options,
      );
      if (failed) {
        const thrown = take(error);
        throw thrown instanceof Error ? thrown : new Error(String(thrown));
      }
      try {
        return text(out, len);
      } finally {
        wasm.__wbindgen_free(out, len, 1);
      }
    },
  };
}

let loading: Promise<Vtracer> | null = null;

/** VTracer, downloaded the first time (the browser keeps the file) and checked. */
export function loadVtracer(): Promise<Vtracer> {
  loading ??= (async () => {
    const response = await fetch(VTRACER_WASM_URL);
    if (!response.ok) throw new Error('download failed');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if ((await sha256(bytes)) !== VTRACER_WASM_SHA256) {
      throw new Error('not the file expected');
    }
    return createVtracer(bytes);
  })().catch(() => {
    // Let the next trace try again, e.g. once the connection is back.
    loading = null;
    throw new Error(
      'Couldn’t load the image tracer. Check your connection and try again.',
    );
  });
  return loading;
}
