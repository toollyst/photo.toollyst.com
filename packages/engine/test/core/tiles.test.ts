import { describe, expect, it } from 'vitest';
import {
  mapTiles,
  rampWeight,
  type TilePixels,
  tileStarts,
} from '../../src/core/tiles';

/** A picture whose color tells where each pixel is. */
function gradient(width: number, height: number): TilePixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = (x * 255) / Math.max(1, width - 1);
      data[i + 1] = (y * 255) / Math.max(1, height - 1);
      data[i + 2] = (x + y) % 256;
      data[i + 3] = 200;
    }
  }
  return { width, height, data };
}

const same = async (tile: Float32Array) => tile.slice();

describe('tileStarts', () => {
  it('is one tile when the side fits', () => {
    expect(tileStarts(100, 256, 32)).toEqual([0]);
    expect(tileStarts(256, 256, 32)).toEqual([0]);
  });

  it('covers the side with tiles that share at least the overlap, the last at the edge', () => {
    for (const length of [257, 300, 480, 481, 1000, 4096]) {
      const starts = tileStarts(length, 256, 32);
      expect(starts[0]).toBe(0);
      expect(starts[starts.length - 1] + 256).toBe(length);
      for (let i = 1; i < starts.length; i++) {
        expect(starts[i - 1] + 256 - starts[i]).toBeGreaterThanOrEqual(32);
      }
    }
  });
});

describe('rampWeight', () => {
  it('rises over the overlap only where a tile comes before or after', () => {
    expect(rampWeight(0, 64, 16, false, false)).toBe(1);
    expect(rampWeight(0, 64, 16, true, false)).toBeCloseTo(0.5 / 16);
    expect(rampWeight(63, 64, 16, false, true)).toBeCloseTo(0.5 / 16);
    expect(rampWeight(32, 64, 16, true, true)).toBe(1);
  });
});

describe('mapTiles', () => {
  it('gives the picture back when each tile comes back as it went', async () => {
    for (const [width, height] of [
      [40, 30],
      [64, 64],
      [150, 97],
    ]) {
      const picture = gradient(width, height);
      const out = await mapTiles(picture, { size: 64, overlap: 12 }, same);
      expect(out.width).toBe(width);
      expect(out.height).toBe(height);
      expect([...out.data]).toEqual([...picture.data]);
    }
  });

  it('keeps alpha and blends tiles without a seam', async () => {
    // Every tile comes back flat, a different gray per tile: where tiles
    // meet the result steps gradually, never by more than one tile's ramp.
    const picture = gradient(200, 120);
    let n = 0;
    const out = await mapTiles(
      picture,
      { size: 64, overlap: 16 },
      async (tile) => new Float32Array(tile.length).fill((n++ % 2) * 0.5),
    );
    let biggest = 0;
    for (let y = 0; y < out.height; y++) {
      for (let x = 1; x < out.width; x++) {
        const i = (y * out.width + x) * 4;
        biggest = Math.max(biggest, Math.abs(out.data[i] - out.data[i - 4]));
        expect(out.data[i + 3]).toBe(200);
      }
    }
    // 0.5 × 255 over a 16 px ramp is 8 a pixel; a seam would be 128.
    expect(biggest).toBeLessThanOrEqual(10);
  });

  it('runs each tile once, saying how far along it is, at the tile size', async () => {
    const seen: [number, number, number][] = [];
    await mapTiles(
      gradient(130, 70),
      { size: 64, overlap: 8 },
      async (tile, done, total) => {
        seen.push([tile.length, done, total]);
        return tile.slice();
      },
    );
    expect(seen.length).toBe(6);
    expect(seen.map(([length]) => length)).toEqual(Array(6).fill(3 * 64 * 64));
    expect(seen.map(([, done]) => done)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(seen.every(([, , total]) => total === 6)).toBe(true);
  });

  it('mirrors a small picture out to the tile, planes red, green, blue', async () => {
    const picture = gradient(3, 2);
    let tile: Float32Array | null = null;
    await mapTiles(picture, { size: 8, overlap: 2 }, async (seen) => {
      tile = seen.slice();
      return seen;
    });
    const at = (plane: number, x: number, y: number) =>
      Math.round(
        (tile as unknown as Float32Array)[plane * 64 + y * 8 + x] * 255,
      );
    // x 0 1 2 1 0 1 2 1, y 0 1 0 1 …
    expect([0, 1, 2, 3, 4].map((x) => at(0, x, 0))).toEqual([
      0, 128, 255, 128, 0,
    ]);
    expect([0, 1, 2].map((y) => at(1, 0, y))).toEqual([0, 255, 0]);
    expect(at(2, 2, 1)).toBe(3);
  });
});
