/*
 * Pictures' bytes let go of at once. A buffer nobody holds stays until the
 * collector comes by, and it counts hundreds of megabytes of them as
 * little: work that goes through many pictures would hold them all.
 */

type Bytes = ArrayBufferLike | ArrayBufferView;

/** Frees these buffers now; whoever still looks at one finds it empty. */
export function letGoOfBytes(...all: readonly Bytes[]) {
  for (const each of all) {
    const buffer = ArrayBuffer.isView(each) ? each.buffer : each;
    if (!(buffer instanceof ArrayBuffer) || !buffer.byteLength) continue;
    // Handed over to no one.
    structuredClone(buffer, { transfer: [buffer] });
  }
}
