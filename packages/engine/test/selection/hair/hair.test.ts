import { describe, expect, it, vi } from 'vitest';

import type { Size } from '../../../src/core/types';
import type { PixelBox } from '../../../src/retouch/pixels';
import {
  cellOf,
  type HairAsk,
  hairFound,
  madeSize,
} from '../../../src/selection/hair/hair';
import {
  LAP,
  SIDE,
  sharesAlong,
  startsAlong,
  tilesOf,
} from '../../../src/selection/hair/tiles';
import {
  IN,
  narrowed,
  OUT,
  trimapOf,
  UNSURE,
} from '../../../src/selection/hair/trimap';

/** A mask of all left of `edge`. */
const leftOf = (edge: number, { width, height }: Size) =>
  Uint8Array.from({ length: width * height }, (_, p) =>
    p % width < edge ? 255 : 0,
  );

const rowOf = (data: Uint8Array, { width }: Size, y = 0) =>
  data.subarray(y * width, (y + 1) * width);

describe('what a model that tells hair is asked', () => {
  const size = { width: 60, height: 3 };

  it('a band round the edge, wider outside; all else is as it was', () => {
    const row = rowOf(trimapOf(leftOf(30, size), size, 10), size);
    expect([...row.subarray(0, 24)]).toEqual(Array(24).fill(IN));
    expect([...row.subarray(24, 40)]).toEqual(Array(16).fill(UNSURE));
    expect([...row.subarray(40)]).toEqual(Array(20).fill(OUT));
  });

  it('and where a brush was, in or out', () => {
    const asked = new Uint8Array(size.width * size.height);
    asked[2] = 1;
    asked[55] = 1;
    const row = rowOf(trimapOf(leftOf(30, size), size, 10, asked), size);
    expect([row[1], row[2], row[55], row[56]]).toEqual([
      IN,
      UNSURE,
      UNSURE,
      OUT,
    ]);
  });

  it('nothing of a mask with no edge', () => {
    const all = new Uint8Array(180).fill(255);
    expect(trimapOf(all, size, 10)).toEqual(all);
    expect(trimapOf(new Uint8Array(180), size, 10)).toEqual(
      new Uint8Array(180),
    );
  });

  it('not where the picture ends, though a mask fades out there', () => {
    const large = { width: 60, height: 40 };
    const faded = leftOf(60, large);
    for (let y = 0; y < 40; y++) faded.fill(60, y * 60 + 58, y * 60 + 60);
    faded.fill(60, 0, 60);
    expect(trimapOf(faded, large, 10)).toEqual(new Uint8Array(2400).fill(IN));
  });

  it('closer up only what the look before was not sure of, and a little round it', () => {
    const trimap = new Uint8Array(180).fill(UNSURE);
    for (let y = 0; y < 3; y++) trimap[y * 60] = IN;
    const alpha = leftOf(30, size);
    for (let y = 0; y < 3; y++) alpha[y * 60 + 40] = 120;
    const row = rowOf(narrowed(alpha, trimap, size, 2), size);
    expect(row[0]).toBe(IN);
    expect([...row.subarray(37, 44)]).toEqual([
      OUT,
      UNSURE,
      UNSURE,
      UNSURE,
      UNSURE,
      UNSURE,
      OUT,
    ]);
    expect(row[20]).toBe(IN);
  });
});

describe('the squares a picture is looked at in', () => {
  it.each([400, 512, 513, 961, 1000, 4500, 6000])(
    'count for one together on every pixel along %i',
    (length) => {
      const starts = startsAlong(length);
      const sums = new Float64Array(length);
      for (const [i, start] of starts.entries()) {
        const shares = sharesAlong(starts, i, length);
        shares.forEach((share, x) => {
          sums[start + x] += share;
        });
      }
      expect(Math.min(...sums)).toBeCloseTo(1, 5);
      expect(Math.max(...sums)).toBeCloseTo(1, 5);
      expect(starts.at(-1)).toBe(Math.max(0, length - SIDE));
      for (let i = 1; i < starts.length; i++) {
        expect(starts[i - 1] + SIDE - starts[i]).toBeGreaterThanOrEqual(LAP);
      }
    },
  );

  it('are only those with something to ask', () => {
    const cells = { width: 100, height: 50 };
    const grid = new Uint8Array(5000);
    grid[25 * 100 + 99] = UNSURE;
    const tiles = tilesOf({ width: 4000, height: 2000 }, grid, cells);
    expect(tiles.length).toBeGreaterThan(0);
    for (const { x, y } of tiles) {
      expect(x + SIDE).toBeGreaterThan(3960);
      expect(y).toBeLessThan(1040);
      expect(y + SIDE).toBeGreaterThan(1000);
    }
  });
});

describe('hair found', () => {
  it('is looked at closer in the picture itself, or in cells of a large one', () => {
    expect(cellOf({ width: 500, height: 300 })).toBe(1);
    expect(cellOf({ width: 2600, height: 1000 })).toBe(1);
    expect(cellOf({ width: 2800, height: 1000 })).toBe(2);
    expect(cellOf({ width: 4000, height: 6000 })).toBe(3);
  });

  it('a mask made smaller is the mean of what each cell covers', () => {
    expect([
      ...madeSize(
        Uint8Array.of(0, 255, 255, 255, 0, 255, 0, 0),
        { width: 4, height: 2 },
        { width: 2, height: 1 },
      ),
    ]).toEqual([128, 128]);
  });

  // A picture that says itself how much of each pixel is in: a soft ramp.
  const size = { width: 1500, height: 700 };
  const ramp = (x: number, width: number) =>
    Math.max(0, Math.min(255, Math.round((780 - (x * 1500) / width) * 6)));
  const picture =
    ({ width }: Size) =>
    (box: PixelBox) => {
      const out = new Uint8Array(box.width * box.height * 4);
      for (let j = 0, i = 0; j < box.height; j++) {
        for (let k = 0; k < box.width; k++, i += 4) {
          out[i] = ramp(box.x + k + 0.5, width);
        }
      }
      return out;
    };
  const ask = vi.fn(async ({ rgba, width, height }: HairAsk) =>
    Uint8Array.from({ length: width * height }, (_, p) => rgba[p * 4]),
  );

  it('to the pixel, without a seam, and what is far from the edge untouched', async () => {
    const mask = leftOf(750, size);
    // Told apart from what the model would say of it.
    mask[5] = 254;
    mask[1495] = 1;
    const said: number[] = [];
    const found = await hairFound(mask, size, 48, {
      picture,
      ask,
      at: (done) => said.push(done),
    });
    for (const y of [0, 340, 699]) {
      const row = rowOf(found, size, y);
      for (let x = 740; x < 780; x++) {
        expect(Math.abs(row[x] - ramp(x + 0.5, 1500))).toBeLessThanOrEqual(2);
      }
      expect(row[600]).toBe(255);
      expect(row[900]).toBe(0);
    }
    expect([found[5], found[1495]]).toEqual([254, 1]);
    // The whole small, then only the squares along the edge.
    const [[first], ...rest] = ask.mock.calls;
    expect([first.width, first.height]).toEqual([640, 299]);
    expect(rest.length).toBeLessThanOrEqual(4);
    expect(said).toEqual([...said].sort((a, b) => a - b));
    expect(said.at(-1)).toBeLessThan(1);
  });

  it('on the pixels of a large picture by their colors, though it is looked at in cells', async () => {
    // Strands two pixels wide, thinner than a cell of three, leaving a dark head.
    const large = { width: 4600, height: 600 };
    const strand = (x: number, y: number) =>
      x < 2300 || (x < 2420 && y % 40 < 2) ? 255 : 0;
    const strands = ({ width, height }: Size) => {
      const [sx, sy] = [large.width / width, large.height / height];
      return (box: PixelBox) => {
        const out = new Uint8Array(box.width * box.height * 4).fill(255);
        for (let j = 0, i = 0; j < box.height; j++) {
          for (let k = 0; k < box.width; k++, i += 4) {
            const x = Math.floor((box.x + k) * sx);
            // The mean of the rows it covers, as a picture made small is.
            const from = Math.floor((box.y + j) * sy);
            const end = Math.max(from + 1, Math.floor((box.y + j + 1) * sy));
            let sum = 0;
            for (let y = from; y < end; y++) sum += strand(x, y);
            out.fill(Math.round(sum / (end - from)), i, i + 3);
          }
        }
        return out;
      };
    };
    ask.mockClear();
    const found = await hairFound(leftOf(2300, large), large, 150, {
      picture: strands,
      ask,
    });
    let [most, least] = [0, 255];
    for (let y = 80; y < 520; y++) {
      for (let x = 2310; x < 2410; x++) {
        const value = found[y * large.width + x];
        if (strand(x, y)) least = Math.min(least, value);
        // Between two strands, and not the pixels at their sides.
        else if (y % 40 > 6 && y % 40 < 36) most = Math.max(most, value);
      }
    }
    // All of it is told, along the cells that were not asked about too.
    expect(found.includes(UNSURE)).toBe(false);
    expect(least).toBeGreaterThan(200);
    expect(most).toBeLessThan(10);
    // No look is larger than the cells are.
    for (const [{ width, height }] of ask.mock.calls) {
      expect(Math.max(width, height)).toBeLessThanOrEqual(640);
    }
  });

  it('is stopped by whoever hears how far it is', async () => {
    ask.mockClear();
    const work = hairFound(leftOf(750, size), size, 48, {
      picture,
      ask,
      at: (done) => {
        if (done) throw new Error('enough');
      },
    });
    await expect(work).rejects.toThrow('enough');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks nothing of a selection with no edge', async () => {
    ask.mockClear();
    const all = new Uint8Array(size.width * size.height).fill(255);
    expect(await hairFound(all, size, 48, { picture, ask })).toEqual(all);
    expect(ask).not.toHaveBeenCalled();
  });
});
