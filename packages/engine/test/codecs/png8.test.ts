import { describe, expect, it } from 'vitest';

import { pngChunks } from '../../src/codecs/apng';
import { encodePng8 } from '../../src/codecs/png8';

async function inflate(bytes: Uint8Array) {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A palette PNG read back: its size, palette, clear entries and pixels' colors. */
async function readPng8(bytes: Uint8Array) {
  const chunks = pngChunks(bytes);
  const of = (type: string) => chunks.find((chunk) => chunk.type === type);
  const header = of('IHDR')?.data as Uint8Array;
  const view = new DataView(header.buffer, header.byteOffset);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const table = of('PLTE')?.data as Uint8Array;
  const alpha = of('tRNS')?.data ?? new Uint8Array(0);
  const rows = await inflate(of('IDAT')?.data as Uint8Array);
  const pixels: number[][] = [];
  for (let y = 0; y < height; y++) {
    expect(rows[y * (width + 1)]).toBe(0);
    for (let x = 0; x < width; x++) {
      const i = rows[y * (width + 1) + 1 + x];
      pixels.push([...table.subarray(i * 3, i * 3 + 3), alpha[i] ?? 255]);
    }
  }
  return {
    width,
    height,
    depth: header[8],
    type: header[9],
    colors: table.length / 3,
    pixels,
  };
}

function picture(
  width: number,
  height: number,
  at: (x: number, y: number) => number[],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

describe('PNG-8', () => {
  it('writes a palette PNG whose pixels read back as drawn, see-through kept', async () => {
    const flag = picture(6, 2, (x, y) =>
      y === 1 && x < 2
        ? [0, 0, 0, 0]
        : x < 3
          ? [255, 0, 0, 255]
          : [0, 0, 255, 255],
    );
    const png = await readPng8(
      await encodePng8(flag, { colors: 256, dither: false }),
    );
    expect(png).toMatchObject({ width: 6, height: 2, depth: 8, type: 3 });
    expect(png.colors).toBe(3);
    expect(png.pixels[0]).toEqual([255, 0, 0, 255]);
    expect(png.pixels[5]).toEqual([0, 0, 255, 255]);
    expect(png.pixels[6][3]).toBe(0);
    expect(png.pixels[8]).toEqual([255, 0, 0, 255]);
  });

  it('keeps colors a level apart apart, so a dithered ramp is not banded', async () => {
    // Grays 64–72 mixed as a dither leaves them: each its own entry.
    const dithered = picture(90, 2, (x, y) => {
      const v = 64 + ((x + y) % 9);
      return [v, v, v, 255];
    });
    const png = await readPng8(
      await encodePng8(dithered, { colors: 256, dither: false }),
    );
    expect(png.colors).toBe(9);
    png.pixels.forEach((pixel, p) => {
      const v = 64 + (((p % 90) + Math.floor(p / 90)) % 9);
      expect(pixel).toEqual([v, v, v, 255]);
    });
  });

  it('keeps to the colors asked for', async () => {
    const ramp = picture(100, 4, (x) => [x * 2, 100, 255 - x * 2, 255]);
    const png = await readPng8(
      await encodePng8(ramp, { colors: 4, dither: true }),
    );
    expect(png.colors).toBeLessThanOrEqual(4);
    expect(new Set(png.pixels.map(String)).size).toBeLessThanOrEqual(4);
  });
});
