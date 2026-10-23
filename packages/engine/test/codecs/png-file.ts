import { chunkBytes } from '../../src/codecs/apng';

/*
 * PNG files made in the test, at any bit depth, color type, filter and
 * interlacing, so no binary fixture is checked in.
 */

const SAMPLES: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

export type PngSpec = {
  width: number;
  height: number;
  depth: number;
  colorType: number;
  interlace?: boolean;
  /** The raw sample (0 – 2^depth − 1, or a palette index) at x, y, channel c. */
  sample: (x: number, y: number, c: number) => number;
  /** The filter of each row (0–4), counted across passes. */
  filter?: (row: number) => number;
  /** Chunks before the image data: PLTE, tRNS, iCCP … */
  chunks?: [string, Uint8Array][];
};

export const through = async (
  bytes: Uint8Array,
  stream: GenericTransformStream,
) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes as BlobPart]).stream().pipeThrough(stream),
    ).arrayBuffer(),
  );

export const deflate = (bytes: Uint8Array) =>
  through(bytes, new CompressionStream('deflate'));

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

export async function pngFile(spec: PngSpec): Promise<Uint8Array> {
  const { width, height, depth, colorType, sample } = spec;
  const samples = SAMPLES[colorType];
  const bitsPerPixel = samples * depth;
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const out: number[] = [];
  let rowNumber = 0;
  for (const [x0, y0, dx, dy] of spec.interlace ? ADAM7 : [[0, 0, 1, 1]]) {
    const across = Math.ceil((width - x0) / dx);
    const down = Math.ceil((height - y0) / dy);
    if (across <= 0 || down <= 0) continue;
    const rowBytes = Math.ceil((across * bitsPerPixel) / 8);
    let previous = new Uint8Array(rowBytes);
    for (let y = 0; y < down; y++) {
      const raw = new Uint8Array(rowBytes);
      for (let x = 0; x < across; x++) {
        for (let c = 0; c < samples; c++) {
          const v = sample(x0 + x * dx, y0 + y * dy, c);
          const s = x * samples + c;
          if (depth === 16) {
            raw[s * 2] = v >> 8;
            raw[s * 2 + 1] = v & 255;
          } else if (depth === 8) raw[s] = v;
          else {
            const bit = s * depth;
            raw[bit >> 3] |= v << (8 - depth - (bit & 7));
          }
        }
      }
      const type = spec.filter?.(rowNumber++) ?? 0;
      out.push(type);
      for (let i = 0; i < rowBytes; i++) {
        const left = i >= bpp ? raw[i - bpp] : 0;
        const up = previous[i];
        const upLeft = i >= bpp ? previous[i - bpp] : 0;
        const predicted = [
          0,
          left,
          up,
          (left + up) >> 1,
          paeth(left, up, upLeft),
        ][type];
        out.push((raw[i] - predicted) & 255);
      }
      previous = raw;
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([depth, colorType, 0, 0, spec.interlace ? 1 : 0], 8);
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunkBytes('IHDR', header),
    ...(spec.chunks ?? []).map(([type, data]) => chunkBytes(type, data)),
    chunkBytes('IDAT', await deflate(Uint8Array.from(out))),
    chunkBytes('IEND', new Uint8Array(0)),
  ];
  const file = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}
