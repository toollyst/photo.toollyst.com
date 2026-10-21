import { chunkBytes } from './apng';
import { indexColors } from './gif';

/*
 * PNG-8, as Photoshop's Save for Web writes it: the picture in at most 256
 * colors (the GIF's palette and dithering), a palette PNG with the
 * see-through pixels as one fully clear entry. Smaller than a full-color
 * PNG for flat art, logos and icons. The rows are deflated by the
 * platform's CompressionStream (zlib), as PNG's IDAT holds them.
 */

export type Png8Options = {
  /** At most this many colors, 2–256 (see-through counts as one). */
  colors: number;
  /** Mix palette colors in a fine pattern for shades the palette lacks. */
  dither: boolean;
};

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

async function zlib(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** RGBA pixels as a palette PNG. */
export async function encodePng8(
  pixels: { data: Uint8ClampedArray; width: number; height: number },
  options: Png8Options,
): Promise<Uint8Array> {
  const { width, height } = pixels;
  const { palette, clear, frames } = indexColors(
    [{ ...pixels, delay: 0 }],
    options.colors,
    options.dither,
  );
  const [indices] = frames;
  const entries = palette.length + (clear >= 0 ? 1 : 0);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  // 8 bits an index, color type 3 (palette); deflate, filters, no interlace.
  header.set([8, 3, 0, 0, 0], 8);
  const table = new Uint8Array(entries * 3);
  for (const [i, color] of palette.entries()) table.set(color, i * 3);
  // Each row starts with its filter: none, as indices filter poorly.
  const rows = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const parts = [
    Uint8Array.from(SIGNATURE),
    chunkBytes('IHDR', header),
    chunkBytes('PLTE', table),
    // Only the clear entry is see-through: the entries before it are opaque.
    ...(clear >= 0
      ? [
          chunkBytes(
            'tRNS',
            Uint8Array.from({ length: clear + 1 }, (_, i) =>
              i === clear ? 0 : 255,
            ),
          ),
        ]
      : []),
    chunkBytes('IDAT', await zlib(rows)),
    chunkBytes('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
