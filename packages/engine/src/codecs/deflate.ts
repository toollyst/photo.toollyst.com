/*
 * zlib (Deflate with its header and checksum), as PNG's IDAT, TIFF's and
 * PSD's Deflate, OpenEXR's ZIP and PDF's FlateDecode hold their bytes: the
 * platform's CompressionStream, in a window or a worker.
 */

/** `bytes` compressed as zlib. */
export async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * zlib bytes inflated, never past `most` bytes: a file that says how big
 * its pieces are can't make one swell (a few KB that inflate to gigabytes).
 * Throws past it, and when the bytes are not zlib.
 */
export async function inflateAtMost(
  bytes: Uint8Array,
  most: number,
): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  const out = new Uint8Array(most);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > most) {
      await reader.cancel();
      throw new Error('It inflates past its size.');
    }
    out.set(value, length);
    length += value.length;
  }
  return length === most ? out : out.subarray(0, length);
}
