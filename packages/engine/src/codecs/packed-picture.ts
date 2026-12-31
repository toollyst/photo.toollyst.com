import { deflate, inflateAtMost } from './deflate';

/*
 * A picture the app made, kept as it is: RGB bytes, nothing lost, packed.
 * What a model drew of a whole photo is written this way beside its work
 * and in a project file (`render/models/model-pictures.ts`), so it is never drawn
 * again: 24 MP takes 34 to 38 MB, half of what it is. Bands of rows, each
 * predicted as PNG's Paeth filter does and deflated on its own, so several
 * threads write and read one file at once.
 *
 * The layout, little endian: `TPIC`, a version, the samples a pixel, two
 * zero bytes, the width, the height, the rows of a band, then each band's
 * length in bytes, then the bands.
 */

/** Pixels as bytes, three (red, green, blue) each, no alpha. */
export type RgbPicture = {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
};

const MAGIC = 0x43495054;
const VERSION = 1;
export const SAMPLES = 3;
const HEADER = 20;
/** The rows of a band. */
export const PACKED_ROWS = 256;

/** How many bands a picture `height` tall has. */
const bandsOf = (height: number, rows: number) => Math.ceil(height / rows);

/** `a`, `b` or `c`, whichever is closest to `a + b − c` (PNG). */
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Rows of `stride` bytes, each byte less what those before it foretell, deflated. */
export function packRows(
  rows: Uint8Array | Uint8ClampedArray,
  stride: number,
): Promise<Uint8Array> {
  const out = new Uint8Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const x = i % stride;
    const left = x < SAMPLES ? 0 : rows[i - SAMPLES];
    const up = i < stride ? 0 : rows[i - stride];
    const corner = x < SAMPLES || i < stride ? 0 : rows[i - stride - SAMPLES];
    out[i] = rows[i] - paeth(left, up, corner);
  }
  return deflate(out);
}

/** The `count` rows a band was packed from. */
export async function unpackRows(
  packed: Uint8Array,
  stride: number,
  count: number,
): Promise<Uint8Array> {
  const rows = await inflateAtMost(packed, stride * count);
  if (rows.length !== stride * count) throw new Error('A band is cut short.');
  for (let i = 0; i < rows.length; i++) {
    const x = i % stride;
    const left = x < SAMPLES ? 0 : rows[i - SAMPLES];
    const up = i < stride ? 0 : rows[i - stride];
    const corner = x < SAMPLES || i < stride ? 0 : rows[i - stride - SAMPLES];
    rows[i] += paeth(left, up, corner);
  }
  return rows;
}

/** The file around bands already packed, top first. */
export function assemblePacked(
  { width, height }: { width: number; height: number },
  bands: readonly Uint8Array[],
): Blob {
  const header = new DataView(new ArrayBuffer(HEADER + bands.length * 4));
  header.setUint32(0, MAGIC, true);
  header.setUint8(4, VERSION);
  header.setUint8(5, SAMPLES);
  header.setUint32(8, width, true);
  header.setUint32(12, height, true);
  header.setUint32(16, PACKED_ROWS, true);
  for (const [k, band] of bands.entries()) {
    header.setUint32(HEADER + k * 4, band.length, true);
  }
  return new Blob([header.buffer, ...(bands as unknown as BlobPart[])]);
}

export type PackedLayout = {
  width: number;
  height: number;
  /** Each band's first row, how many it has, and where its bytes are in the file. */
  bands: { top: number; rows: number; at: number; bytes: number }[];
};

/** Where a file's bands are; throws when it isn't a picture packed this way, or is cut short. */
export async function packedLayout(file: Blob): Promise<PackedLayout> {
  const broken = () => new Error('This is not a picture the app kept.');
  if (file.size < HEADER) throw broken();
  const head = new DataView(await file.slice(0, HEADER).arrayBuffer());
  const [width, height, rows] = [8, 12, 16].map((at) =>
    head.getUint32(at, true),
  );
  if (
    head.getUint32(0, true) !== MAGIC ||
    head.getUint8(4) !== VERSION ||
    head.getUint8(5) !== SAMPLES ||
    !width ||
    !height ||
    !rows
  ) {
    throw broken();
  }
  const count = bandsOf(height, rows);
  const table = await file.slice(HEADER, HEADER + count * 4).arrayBuffer();
  if (table.byteLength !== count * 4) throw broken();
  const lengths = new DataView(table);
  let at = HEADER + count * 4;
  const bands = Array.from({ length: count }, (_, k) => {
    const bytes = lengths.getUint32(k * 4, true);
    const band = {
      top: k * rows,
      rows: Math.min(rows, height - k * rows),
      at,
      bytes,
    };
    at += bytes;
    return band;
  });
  if (at !== file.size) throw broken();
  return { width, height, bands };
}
