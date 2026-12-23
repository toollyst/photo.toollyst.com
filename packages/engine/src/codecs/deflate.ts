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

/** Bytes compressed as zlib: `deflate` here, or the same on another thread. */
export type Deflate = (bytes: Uint8Array) => Promise<Uint8Array>;

/**
 * A file's Deflate stream inflated: zlib, or raw Deflate (as a ZIP holds
 * its files) when `raw`. Null as soon as it inflates past `most` bytes (a
 * deflate bomb); throws when the bytes are not Deflate. Read and kept a
 * piece at a time, so the file is never whole in memory.
 */
export async function inflateFile(
  file: Blob,
  raw: boolean,
  most = Number.POSITIVE_INFINITY,
): Promise<Blob | null> {
  let seen = 0;
  let past = false;
  const counted = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      seen += chunk.byteLength;
      if (seen > most) {
        past = true;
        throw new Error('It inflates past its size.');
      }
      out.enqueue(chunk);
    },
  });
  const stream = file
    .stream()
    .pipeThrough(new DecompressionStream(raw ? 'deflate-raw' : 'deflate'))
    .pipeThrough(counted);
  try {
    return await new Response(stream).blob();
  } catch (error) {
    if (past) return null;
    throw error;
  }
}

/**
 * One zlib stream made a piece at a time, for bytes too large to hold at
 * once: the same bytes `deflate` makes of all of them. One piece at a
 * time: the next goes in once `push` has answered.
 */
export type DeflateStream = {
  /** Puts bytes in (they may be handed over, the caller's emptied); what has come out by then. */
  push(bytes: Uint8Array): Promise<Uint8Array>;
  /** Ends the stream; the rest of it. */
  finish(): Promise<Uint8Array>;
  /** Lets the stream go unfinished. */
  abort(): void;
};

/** How bytes are compressed as zlib: all at once, and as a stream. */
export type Deflater = { pack: Deflate; open: () => DeflateStream };

/** `deflate` a piece at a time, on this thread. */
export function deflateStream(): DeflateStream {
  const { readable, writable } = new CompressionStream('deflate');
  const writer = writable.getWriter();
  const reader = readable.getReader();
  let out: Uint8Array[] = [];
  const read = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      out.push(value);
    }
  })();
  // Heard at `finish`; a failure before it is the writer's too.
  read.catch(() => {});
  const taken = () => {
    const bytes = new Uint8Array(out.reduce((sum, b) => sum + b.length, 0));
    let at = 0;
    for (const each of out) {
      bytes.set(each, at);
      at += each.length;
    }
    out = [];
    return bytes;
  };
  return {
    async push(bytes) {
      await writer.write(bytes as BufferSource);
      return taken();
    },
    async finish() {
      await writer.close();
      await read;
      return taken();
    },
    abort() {
      out = [];
      writer.abort().catch(() => {});
    },
  };
}

/** Compresses on this thread. */
export const platformDeflater: Deflater = {
  pack: deflate,
  open: deflateStream,
};

/**
 * Runs `work` with streams opened by `open`; lets every one of them go
 * when it fails, finished or not.
 */
export async function withStreams<T>(
  count: number,
  open: () => DeflateStream,
  work: (streams: DeflateStream[]) => Promise<T>,
): Promise<T> {
  const streams = Array.from({ length: count }, open);
  try {
    return await work(streams);
  } catch (error) {
    for (const stream of streams) stream.abort();
    throw error;
  }
}
