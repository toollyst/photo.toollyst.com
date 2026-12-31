import { describe, expect, it } from 'vitest';

import {
  blendTile,
  colorSink,
  halve,
  levelSink,
  pixelSink,
  runTiles,
  type TileModel,
  tileStarts,
  tilesOf,
  withAlpha,
} from '../../../src/core/pixels/tiles';
import type { LevelPixels, Pixels } from '../../../src/retouch/pixels';

/** A picture of noise, the same every run. */
function noise(width: number, height: number, alpha = () => 255): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    data[i] = (i + 1) % 4 ? seed % 256 : alpha();
  }
  return { width, height, data };
}

/** Nearest neighbour, `scale` times larger: what a perfectly local model would draw. */
function nearest(picture: Pixels, scale: number): Pixels {
  const width = picture.width * scale;
  const height = picture.height * scale;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from =
        (Math.floor(y / scale) * picture.width + Math.floor(x / scale)) * 4;
      data.set(picture.data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** A stand-in model: nearest neighbour of its tile, plus `edge` near the tile's sides. */
const standIn =
  (scale: number, edge = 0, calls: number[][] = []): TileModel =>
  async (planes, width, height) => {
    calls.push([width, height]);
    const count = width * height;
    const out = width * scale * (height * scale);
    const drawn = new Float32Array(3 * out);
    for (let y = 0; y < height * scale; y++) {
      for (let x = 0; x < width * scale; x++) {
        const from = Math.floor(y / scale) * width + Math.floor(x / scale);
        const near =
          Math.min(x, y, width * scale - 1 - x, height * scale - 1 - y) <
          4 * scale;
        for (let c = 0; c < 3; c++) {
          drawn[c * out + y * width * scale + x] =
            planes[c * count + from] + (near ? edge : 0);
        }
      }
    }
    return drawn;
  };

/** Whether two pixel arrays are the same, byte for byte. */
function same(a: Pixels, b: Pixels) {
  if (a.data.length !== b.data.length) return false;
  for (let i = 0; i < a.data.length; i++) {
    if (a.data[i] !== b.data[i]) return false;
  }
  return true;
}

describe('tiles', () => {
  it('cover every side, each overlapping the one before by at least the overlap', () => {
    for (const size of [1, 100, 128, 129, 240, 241, 500, 1000, 1777]) {
      const starts = tileStarts(size, 128, 16);
      expect(starts[0]).toBe(0);
      expect(Math.min(128, size) + starts[starts.length - 1]).toBe(size);
      for (let i = 1; i < starts.length; i++) {
        expect(starts[i]).toBeGreaterThan(starts[i - 1]);
        expect(starts[i - 1] + 128 - starts[i]).toBeGreaterThanOrEqual(16);
      }
    }
  });

  it('know how much the tiles left of and above them cover', () => {
    const tiles = tilesOf(300, 130, 128, 16);
    // Columns at 0, 112, 172; rows at 0, 2.
    expect(tiles.map(({ x, y, left, top }) => [x, y, left, top])).toEqual([
      [0, 0, 0, 0],
      [112, 0, 16, 0],
      [172, 0, 68, 0],
      [0, 2, 0, 126],
      [112, 2, 16, 126],
      [172, 2, 68, 126],
    ]);
    expect(tilesOf(50, 40, 128, 16)).toEqual([
      { x: 0, y: 0, width: 50, height: 40, left: 0, top: 0 },
    ]);
  });
});

describe('blending a tile in', () => {
  const solid = (value: number): Pixels => ({
    width: 8,
    height: 8,
    data: new Uint8ClampedArray(8 * 8 * 4).fill(value),
  });

  it('fades from what is under it to the tile across the overlap', () => {
    const blended = blendTile(solid(200), solid(0), 4, 0);
    const at = (x: number, y: number) => blended.data[(y * 8 + x) * 4];
    // The first column is mostly what was there, the overlap's end the tile.
    expect(at(0, 3)).toBe(Math.round(200 * (0.5 / 4)));
    expect(at(3, 3)).toBe(Math.round(200 * (3.5 / 4)));
    expect(at(4, 3)).toBe(200);
    expect(at(7, 7)).toBe(200);
  });

  it('fades in both ways at a corner, and leaves a first tile as it is', () => {
    const blended = blendTile(solid(200), solid(0), 4, 4);
    expect(blended.data[0]).toBe(Math.round(200 * (0.5 / 4) ** 2));
    expect(blended.data[(7 * 8 + 1) * 4]).toBe(Math.round(200 * (1.5 / 4)));
    const first = solid(200);
    expect(blendTile(first, null, 0, 0)).toBe(first);
  });
});

describe('upscaling in tiles', () => {
  it('draws a local model the same as on the whole picture: no seams', async () => {
    const picture = noise(300, 200);
    const sink = pixelSink(1200, 800);
    const calls: number[][] = [];
    await runTiles(
      picture,
      { tile: 128, overlap: 16, scale: 4, factor: 4 },
      standIn(4, 0, calls),
      sink,
    );
    expect(same(sink.pixels, nearest(picture, 4))).toBe(true);
    // Every tile the model saw is at most the tile size.
    expect(calls.every(([w, h]) => w <= 128 && h <= 128)).toBe(true);
    expect(calls).toHaveLength(3 * 2);
  });

  it('halves a ×4 model for ×2', async () => {
    const picture = noise(150, 90);
    const sink = pixelSink(300, 180);
    await runTiles(
      picture,
      { tile: 64, overlap: 16, scale: 4, factor: 2 },
      standIn(4),
      sink,
    );
    expect(same(sink.pixels, nearest(picture, 2))).toBe(true);
  });

  it('hides what a model gets wrong at a tile’s sides', async () => {
    // Flat grey, and a model that brightens 4 px along every side of a tile.
    const picture: Pixels = {
      width: 240,
      height: 40,
      data: new Uint8ClampedArray(240 * 40 * 4).fill(128),
    };
    const sink = pixelSink(480, 80);
    await runTiles(
      picture,
      { tile: 128, overlap: 32, scale: 2, factor: 2 },
      standIn(2, 0.3),
      sink,
    );
    // Across the seams between the tiles (starting at 96 and 112 in the
    // picture), the brightened sides fade out: no column jumps by much.
    // The picture's own sides have no tile next to them and stay bright.
    const row = 40;
    let jump = 0;
    for (let x = 12; x < 468; x++) {
      const at = (column: number) => sink.pixels.data[(row * 480 + column) * 4];
      jump = Math.max(jump, Math.abs(at(x) - at(x - 1)));
    }
    expect(jump).toBeLessThan(12);
  });

  it('keeps the picture’s transparency, scaled smoothly', async () => {
    // Clear on the left half, opaque on the right.
    const picture = noise(64, 16);
    for (let i = 0; i < 64 * 16; i++) {
      picture.data[i * 4 + 3] = i % 64 < 32 ? 0 : 255;
    }
    const sink = pixelSink(128, 32);
    await runTiles(
      picture,
      { tile: 32, overlap: 8, scale: 2, factor: 2 },
      standIn(2),
      sink,
    );
    const alpha = (x: number) => sink.pixels.data[(10 * 128 + x) * 4 + 3];
    expect(alpha(0)).toBe(0);
    expect(alpha(60)).toBe(0);
    expect(alpha(64)).toBeGreaterThan(0);
    expect(alpha(64)).toBeLessThan(255);
    expect(alpha(127)).toBe(255);
  });

  it('gives the colors alone the same, the transparency put over the whole of them', async () => {
    const picture = noise(200, 90);
    for (let i = 3; i < picture.data.length; i += 4) {
      picture.data[i] = (i / 4) % 200 < 120 ? 255 : (i * 7) % 256;
    }
    const plan = { tile: 64, overlap: 16, scale: 2, factor: 2 };
    const whole = pixelSink(400, 180);
    await runTiles(picture, plan, standIn(2), whole);
    const colors = new Uint8ClampedArray(400 * 180 * 3);
    await runTiles(picture, plan, standIn(2), colorSink(colors, 400));
    const data = new Uint8ClampedArray(400 * 180 * 4);
    for (let i = 0; i < 400 * 180; i++) {
      data.set(colors.subarray(i * 3, i * 3 + 3), i * 4);
    }
    const laid = { width: 400, height: 180, data };
    withAlpha(laid, picture, { x: 0, y: 0 }, 2);
    expect(data).toEqual(whole.pixels.data);
  });

  it('says how far along it is: the tiles laid of all of them', async () => {
    const said: [number, number][] = [];
    await runTiles(
      noise(40, 40),
      { tile: 24, overlap: 8, scale: 2, factor: 2 },
      standIn(2),
      pixelSink(80, 80),
      { progress: (done, total) => said.push([done, total]) },
    );
    expect(said).toEqual([
      [0, 4],
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
    ]);
  });
});

describe('keeping the model busy', () => {
  /** A model whose tiles come back when the test says, each its tile as it went. */
  const held = () => {
    const asked: { width: number; done: () => void; fail: () => void }[] = [];
    const model: TileModel = (planes, width) =>
      new Promise((resolve, reject) => {
        asked.push({
          width,
          done: () => resolve(planes),
          fail: () => reject(new Error('the model failed')),
        });
      });
    return { asked, model };
  };
  const settle = () => new Promise((done) => setTimeout(done, 0));

  it('is given the next tile while it draws one, and the tiles are laid in their order', async () => {
    const picture = noise(150, 40);
    const { asked, model } = held();
    const laid: number[] = [];
    const sink = levelSink(150, 40);
    const running = runTiles(
      picture,
      { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
      model,
      {
        lay: (tile, x, y, left, top) => {
          laid.push(x);
          sink.lay(tile, x, y, left, top);
        },
      },
    );
    await settle();
    // The first tile is out and the second already asked for; no more.
    expect(asked).toHaveLength(2);
    // The second comes back first: nothing is laid until the first has.
    asked[1].done();
    await settle();
    expect(laid).toEqual([]);
    asked[0].done();
    await settle();
    expect(laid).toEqual([0, 52]);
    expect(asked).toHaveLength(3);
    asked[2].done();
    await running;
    expect(laid).toEqual([0, 52, 86]);
    // As if each tile had been drawn alone.
    const alone = levelSink(150, 40);
    await runTiles(
      picture,
      { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
      async (planes) => planes,
      alone,
    );
    expect(sink.pixels.data).toEqual(alone.pixels.data);
  });

  it('stops once it is no longer wanted, after the tile the model is drawing', async () => {
    const { asked, model } = held();
    const replaced = new Error('replaced');
    let wanted = true;
    const said: number[] = [];
    const running = runTiles(
      noise(400, 40),
      { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
      model,
      levelSink(400, 40),
      {
        progress: (done) => said.push(done),
        check: () => {
          if (!wanted) throw replaced;
        },
      },
    );
    running.catch(() => {});
    await settle();
    asked[0].done();
    await settle();
    // The first is laid, the next two out: the second drawing, the third asked.
    expect(said).toEqual([0, 1]);
    expect(asked).toHaveLength(3);
    // A newer run changed the layer: the tile being drawn is laid, and
    // nothing more goes to the model.
    wanted = false;
    asked[1].done();
    await expect(running).rejects.toBe(replaced);
    expect(said).toEqual([0, 1, 2]);
    asked[2].done();
    await settle();
    expect(asked).toHaveLength(3);
  });

  it('asks nothing of the model when it is not wanted from the start', async () => {
    const { asked, model } = held();
    await expect(
      runTiles(
        noise(150, 40),
        { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
        model,
        levelSink(150, 40),
        {
          check: () => {
            throw new Error('replaced');
          },
        },
      ),
    ).rejects.toThrow('replaced');
    expect(asked).toHaveLength(0);
  });

  it('fails with the tile that failed, the one asked after it let go', async () => {
    const { asked, model } = held();
    const running = runTiles(
      noise(150, 40),
      { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
      model,
      levelSink(150, 40),
    );
    await settle();
    asked[0].fail();
    await expect(running).rejects.toThrow('the model failed');
    // Its failure is no one's to handle: no unhandled rejection.
    asked[1].fail();
    await settle();
    expect(asked).toHaveLength(2);
  });
});

describe('halving', () => {
  it('averages each four pixels', () => {
    const pixels: Pixels = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        0, 0, 0, 255, 100, 100, 100, 255, 200, 200, 200, 255, 100, 100, 100,
        255,
      ]),
    };
    expect([...halve(pixels).data]).toEqual([100, 100, 100, 255]);
  });
});

describe('a model of a fixed size, the same size out', () => {
  /** The picture mirrored out to `side`, for checking what a tile saw. */
  const plane = (
    seen: Float32Array,
    side: number,
    c: number,
    x: number,
    y: number,
  ) => Math.round(seen[c * side * side + y * side + x] * 255);

  it('gives the picture back when each tile comes back as it went', async () => {
    for (const [width, height] of [
      [40, 30],
      [64, 64],
      [150, 97],
    ]) {
      const picture = noise(width, height);
      const sink = pixelSink(width, height);
      await runTiles(
        picture,
        { tile: 64, overlap: 12, scale: 1, factor: 1, fixed: true },
        async (planes) => planes,
        sink,
      );
      expect(same(sink.pixels, picture)).toBe(true);
    }
  });

  it('shows the model every tile at its size, a small picture mirrored out', async () => {
    const picture: Pixels = {
      width: 3,
      height: 2,
      data: new Uint8ClampedArray([
        0, 0, 0, 255, 100, 10, 0, 255, 200, 20, 0, 255, 0, 30, 0, 255, 100, 40,
        0, 255, 200, 50, 0, 255,
      ]),
    };
    const seen: Float32Array[] = [];
    const sink = pixelSink(3, 2);
    await runTiles(
      picture,
      { tile: 8, overlap: 2, scale: 1, factor: 1, fixed: true },
      async (planes, width, height) => {
        expect([width, height]).toEqual([8, 8]);
        seen.push(planes.slice());
        return planes;
      },
      sink,
    );
    expect(seen).toHaveLength(1);
    // x 0 1 2 1 0 …, y 0 1 0 …
    expect([0, 1, 2, 3, 4].map((x) => plane(seen[0], 8, 0, x, 0))).toEqual([
      0, 100, 200, 100, 0,
    ]);
    expect([0, 1, 2].map((y) => plane(seen[0], 8, 1, 0, y))).toEqual([
      0, 30, 0,
    ]);
    expect(same(sink.pixels, picture)).toBe(true);
  });

  it('gives the model each byte over 255, as a 32-bit float', async () => {
    const picture = noise(90, 70);
    const seen: { planes: Float32Array; x: number; y: number }[] = [];
    const starts = tilesOf(90, 70, 32, 6);
    await runTiles(
      picture,
      { tile: 32, overlap: 6, scale: 1, factor: 1, fixed: true },
      async (planes) => {
        const { x, y } = starts[seen.length];
        seen.push({ planes: planes.slice(), x, y });
        return planes;
      },
      pixelSink(90, 70),
    );
    let apart = 0;
    for (const { planes, x: x0, y: y0 } of seen) {
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 32; x++) {
          const from = ((y0 + y) * 90 + x0 + x) * 4;
          for (let c = 0; c < 3; c++) {
            const v = planes[c * 32 * 32 + y * 32 + x];
            if (v !== Math.fround(picture.data[from + c] / 255)) apart++;
          }
        }
      }
    }
    expect(seen).toHaveLength(starts.length);
    expect(apart).toBe(0);
  });
});

describe('tiles kept unrounded (the GPU engine)', () => {
  /** A model that darkens its tile to `k` of it: drawn values between levels. */
  const darker =
    (k: number): TileModel =>
    async (planes) =>
      planes.map((v) => v * k);

  it('lays what the model drew as it drew it, blended across the overlaps', async () => {
    const picture = noise(300, 140);
    const sink = levelSink(300, 140);
    await runTiles(
      picture,
      { tile: 64, overlap: 16, scale: 1, factor: 1, fixed: true },
      darker(0.9),
      sink,
    );
    // Every tile drew the same at a pixel, so the overlaps blend nothing
    // in: each pixel is its own color times 0.9, not rounded.
    let most = 0;
    for (let i = 0; i < picture.data.length; i++) {
      const expected = i % 4 === 3 ? 255 : picture.data[i] * 0.9;
      most = Math.max(most, Math.abs(sink.pixels.data[i] - expected));
    }
    expect(most).toBeLessThan(1e-3);
  });

  it('is within the bytes’ rounding of them: half a level a tile and a blend', async () => {
    const picture = noise(200, 90);
    const bytes = pixelSink(200, 90);
    const levels = levelSink(200, 90);
    // A model that draws a tile a little differently along its sides.
    const plan = { tile: 48, overlap: 16, scale: 1, factor: 1, fixed: true };
    const edgy: TileModel = async (planes, width, height) => {
      const count = width * height;
      return planes.map((v, i) => {
        const x = (i % count) % width;
        return v * (x < 8 ? 0.83 : 0.91);
      });
    };
    await runTiles(picture, plan, edgy, bytes);
    await runTiles(picture, plan, edgy, levels);
    let most = 0;
    let between = 0;
    for (let i = 0; i < picture.data.length; i++) {
      const apart = Math.abs(bytes.pixels.data[i] - levels.pixels.data[i]);
      most = Math.max(most, apart);
      if (levels.pixels.data[i] % 1 !== 0) between++;
    }
    // Where four tiles meet, the bytes round each of them and each of the
    // three blends: up to 2 levels, past one here (docs/high-bit-pipeline.md
    // §7, denoise).
    expect(most).toBeLessThanOrEqual(2);
    expect(most).toBeGreaterThan(1);
    expect(between).toBeGreaterThan(0);
  });

  it('clips what the model draws past 0–1, as bytes do', async () => {
    const picture = noise(20, 20);
    const sink = levelSink(20, 20);
    await runTiles(
      picture,
      { tile: 32, overlap: 8, scale: 1, factor: 1, fixed: true },
      async (planes) => planes.map((v) => v * 3 - 1),
      sink,
    );
    const values = [...sink.pixels.data];
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBe(255);
  });

  it('halves a ×4 model for ×2 without rounding, and gives no alpha of its own', async () => {
    const picture = noise(70, 50, () => 128);
    const sink = levelSink(140, 100);
    await runTiles(
      picture,
      { tile: 32, overlap: 8, scale: 4, factor: 2 },
      standIn(4),
      sink,
    );
    const at = (x: number, y: number, c: number) =>
      sink.pixels.data[(y * 140 + x) * 4 + c];
    // Nearest ×4 halved is nearest ×2: each pixel its own level.
    expect(at(13, 9, 1)).toBe(picture.data[(4 * 70 + 6) * 4 + 1]);
    expect(at(13, 9, 3)).toBe(255);
  });

  it('takes the picture’s transparency over the whole result as the bytes take it per tile', async () => {
    const picture = noise(64, 16);
    for (let i = 0; i < 64 * 16; i++) {
      picture.data[i * 4 + 3] = i % 64 < 32 ? 0 : 255;
    }
    const plan = { tile: 32, overlap: 8, scale: 2, factor: 2 };
    const bytes = pixelSink(128, 32);
    const levels = levelSink(128, 32);
    await runTiles(picture, plan, standIn(2), bytes);
    await runTiles(picture, plan, standIn(2), levels);
    const whole: LevelPixels = withAlpha(
      levels.pixels,
      picture,
      { x: 0, y: 0 },
      2,
    );
    for (let i = 3; i < whole.data.length; i += 4) {
      expect(Math.abs(whole.data[i] - bytes.pixels.data[i])).toBeLessThan(0.51);
    }
  });

  it('blends and halves levels without rounding', () => {
    const tile: LevelPixels = {
      width: 2,
      height: 2,
      data: new Float32Array(16).fill(101),
    };
    const under: LevelPixels = {
      width: 2,
      height: 2,
      data: new Float32Array(16).fill(0),
    };
    const blended = blendTile(tile, under, 2, 0);
    expect(blended.data[0]).toBeCloseTo(101 * 0.25, 5);
    expect(halve(blended).data[0]).toBeCloseTo(101 * 0.5, 5);
  });
});
