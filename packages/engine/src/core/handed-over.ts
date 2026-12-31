/** What of a message can be handed from thread to thread and not copied: the buffers under its pixels, and its pictures. */
export function handedOver(value: unknown): Transferable[] {
  const found = new Set<Transferable>();
  const look = (each: unknown) => {
    if (ArrayBuffer.isView(each)) {
      if (each.buffer instanceof ArrayBuffer) found.add(each.buffer);
    } else if (
      typeof ImageBitmap !== 'undefined' &&
      each instanceof ImageBitmap
    ) {
      found.add(each);
    } else if (Array.isArray(each)) {
      // A list of plain numbers holds none.
      if (typeof each[0] === 'object') for (const inner of each) look(inner);
    } else if (each && typeof each === 'object') {
      for (const inner of Object.values(each)) look(inner);
    }
  };
  look(value);
  return [...found];
}
