/*
 * Model worker only. One call into the model runtime at a time. ONNX
 * Runtime Web on WebGPU is not re-entrant: while one call waits on the GPU
 * (a run reading its outputs back, a session loading), a second call into
 * the same runtime breaks it: a second run fails to read its buffers,
 * opening a session meanwhile corrupts the runtime's memory, and after
 * that its runs never end. This happens across sessions too (SAM's encoder
 * and decoder are two), so every call waits for the one before it.
 */

/** A queue: `turn(work)` starts `work` once every work given before it has ended. */
export function oneAtATime() {
  let last: Promise<unknown> = Promise.resolve();
  return function turn<T>(work: () => Promise<T>): Promise<T> {
    const mine = last.then(work);
    // A failed call doesn't hold up the next.
    last = mine.catch(() => undefined);
    return mine;
  };
}
