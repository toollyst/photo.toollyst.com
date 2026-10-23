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
