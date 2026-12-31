import { expect } from 'vitest';

/*
 * Two arrays of pixels are equal when their bytes are: told in one look, not
 * a key at a time as any two objects are (half the engine's tests went on
 * that). Where a byte differs the usual way decides, and says where.
 */

/** @param {unknown} value */
const isTyped = (value) =>
  ArrayBuffer.isView(value) && !(value instanceof DataView);

expect.addEqualityTesters([
  (a, b) => {
    if (!isTyped(a) || !isTyped(b)) return undefined;
    if (a.constructor !== b.constructor || a.length !== b.length)
      return undefined;
    const bytes = (of) => Buffer.from(of.buffer, of.byteOffset, of.byteLength);
    return bytes(a).equals(bytes(b)) ? true : undefined;
  },
]);
