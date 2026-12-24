import { describe, expect, it } from 'vitest';

import {
  boundaryWarp,
  CELL,
  cropToFilled,
  FINE,
  stretchedFrom,
  stretchTable,
} from '../../src/stack/boundary-warp';
import {
  CLEAR_ALPHA,
  FILL_CUT,
  type FillCut,
  fillCores,
  fillEdges,
  filledInPieces,
  fillPieces,
} from '../../src/stack/fill-edges';
import type { Pixels } from '../../src/stack/panorama';

/** A panorama whose picture bows: its top and bottom curve in toward the ends, clear outside. */
function bowed(width: number, height: number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    const sag = 0.2 * height * ((2 * x) / (width - 1) - 1) ** 2;
    for (let y = 0; y < height; y++) {
      if (y < sag || y > height - 1 - sag) continue;
      // Stripes across, so a column's stretch shows in where they fall.
      const v = Math.floor(((y - sag) / (height - 1 - 2 * sag)) * 4) % 2;
      data.set([v * 255, 100, 50, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

const clear = ({ data }: Pixels) => {
  let n = 0;
  for (let p = 3; p < data.length; p += 4) if (data[p] < 128) n++;
  return n / (data.length / 4);
};

describe('boundary warp', () => {
  it('fills the rectangle at 100, about half way at 50, and nothing at 0', () => {
    const pano = bowed(200, 100);
    expect(clear(pano)).toBeGreaterThan(0.1);
    expect(boundaryWarp(pano, 0)).toBe(pano);
    const half = boundaryWarp(pano, 0.5);
    const full = boundaryWarp(pano, 1);
    expect(clear(full)).toBeLessThan(0.01);
    expect(clear(half)).toBeLessThan(clear(pano) * 0.7);
    expect(clear(half)).toBeGreaterThan(clear(full));
    expect(full.width).toBe(200);
    expect(full.height).toBe(100);
  });

  it('stretches each column to the height: an end column’s stripes land where the middle’s are', () => {
    const full = boundaryWarp(bowed(200, 100), 1);
    const red = (x: number, y: number) => full.data[(y * 200 + x) * 4];
    // Rows 0–24 dark, 25–49 light… in the middle, and near the ends too.
    for (const x of [10, 100, 190]) {
      expect(red(x, 12)).toBeLessThan(60);
      expect(red(x, 37)).toBeGreaterThan(200);
      expect(red(x, 62)).toBeLessThan(60);
      expect(red(x, 87)).toBeGreaterThan(200);
    }
  });

  it('brings no black in from the clear', () => {
    const full = boundaryWarp(bowed(200, 100), 1);
    for (let p = 0; p < full.data.length; p += 4) {
      if (full.data[p + 3] > 0) expect(full.data[p + 1]).toBeGreaterThan(95);
    }
  });

  it('leaves a picture with no clear as it is', () => {
    const pano = bowed(200, 100);
    const filled = cropToFilled(pano);
    expect(clear(filled)).toBe(0);
    expect(cropToFilled(filled)).toBe(filled);
    expect(boundaryWarp(filled, 1).data).toEqual(filled.data);
  });

  it('keeps more after the warp than a crop alone', () => {
    const pano = bowed(200, 100);
    const cropped = cropToFilled(pano);
    const warped = cropToFilled(boundaryWarp(pano, 1));
    expect(warped.width * warped.height).toBeGreaterThan(
      1.4 * cropped.width * cropped.height,
    );
  });
});

describe('fill edges', () => {
  it('fills the clear from the picture, every pixel opaque, the picture kept', () => {
    const pano = bowed(120, 60);
    const filled = fillEdges(pano);
    expect(clear(filled)).toBe(0);
    expect(filled.data.every((v, k) => k % 4 !== 3 || v === 255)).toBe(true);
    // What was picture stays; what was clear takes the picture's colors.
    for (let p = 0; p < pano.data.length; p += 4) {
      if (pano.data[p + 3] === 255) {
        expect(filled.data[p]).toBe(pano.data[p]);
      } else {
        expect(Math.abs(filled.data[p + 1] - 100)).toBeLessThan(10);
      }
    }
    expect(fillEdges(filled)).toBe(filled);
  });

  it('given a hole, fills only there: the clear outside it stays', () => {
    const pano = bowed(120, 60);
    const { width, height } = pano;
    // The left half's clear only.
    const hole = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width / 2; x++) {
        const p = y * width + x;
        if (pano.data[p * 4 + 3] < 128) hole[p] = 1;
      }
    }
    const filled = fillEdges(pano, hole);
    for (let p = 0; p < width * height; p++) {
      const a = filled.data[p * 4 + 3];
      if (hole[p]) expect(a).toBe(255);
      else expect(a).toBe(pano.data[p * 4 + 3]);
    }
  });
});

describe('where a line stretches from, as the GPU works it out', () => {
  /** Pixel `k` of line `line`, by the table and the shader's whole numbers. */
  const placeOf = (
    table: Float32Array,
    line: number,
    k: number,
    last: number,
  ) => {
    const cell = Math.floor(k / CELL);
    const at = line * (Math.floor(last / CELL) * 2 + 3);
    const part =
      table[at + 2 + cell * 2] + Math.imul(table[at], k - cell * CELL);
    expect(Math.abs(part)).toBeLessThan(2 ** 31);
    return [
      table[at + 1 + cell * 2] + (part >> 24),
      (part & 0xffffff) / FINE,
    ] as const;
  };

  it('is the double’s place to a hundredth of what a level of 4096 allows, however long the line', () => {
    // Between black and white a pixel apart, 1/4096 of a level is 2.4e-4 px.
    for (const length of [1, 33, 3278, 4000, 9600, 16384, 30000]) {
      const last = length - 1;
      const edges = {
        start: Float64Array.of(0, 0.03 * last, 0.3 * last + 1 / 3, 0.6 * last),
        // The last line's edges cross: it runs the other way.
        end: Float64Array.of(last, 0.98 * last, 0.7 * last, 0.4 * last),
      };
      for (const amount of [0.01, 0.25, 0.6, 1]) {
        const table = stretchTable(edges, last, amount);
        let most = 0;
        for (let line = 0; line < 4; line++) {
          for (let k = 0; k < length; k++) {
            const [whole, part] = placeOf(table, line, k, last);
            const place = stretchedFrom(
              edges.start[line],
              edges.end[line],
              last,
              k,
              amount,
            );
            most = Math.max(most, Math.abs(whole + part - place));
          }
        }
        expect(most, `${length} px, ${amount}`).toBeLessThan(2.4e-6);
      }
    }
  });
});

describe('how a fill is divided', () => {
  const all = ({ width, height }: { width: number; height: number }) =>
    fillPieces(
      { width, height },
      fillCores({ width, height }).map(() => 1),
    );

  it('goes by the size alone: whole up to 48 MP, then in the fewest pieces that each fit it', () => {
    // Two shots of 24 MP are filled whole.
    const two = { width: 9600, height: 4000 };
    expect(fillCores(two)).toEqual([{ x: 0, y: 0, ...two }]);
    expect(fillPieces(two, [1])).toEqual([
      { core: { x: 0, y: 0, ...two }, around: { x: 0, y: 0, ...two } },
    ]);
    expect(fillCores({ width: 8000, height: 6000 })).toHaveLength(1);
    // Two of 45 MP (64 MP) in two, each as large as 48 MP goes: its height
    // whole, and 2,812 px of the other half beside its own.
    const large = { width: 11100, height: 5740 };
    const half = { y: 0, width: 5550, height: 5740 };
    const area = { y: 0, width: 8362, height: 5740 };
    expect(all(large)).toEqual([
      { core: { x: 0, ...half }, around: { x: 0, ...area } },
      { core: { x: 5550, ...half }, around: { x: 2738, ...area } },
    ]);
    // Upright, the same the other way.
    expect(
      all({ width: 5740, height: 11100 }).map(({ around }) => around),
    ).toEqual([
      { x: 0, y: 0, width: 5740, height: 8362 },
      { x: 0, y: 2738, width: 5740, height: 8362 },
    ]);
    // Three of 45 MP in three; a square too large for a few across is cut both ways.
    expect(all({ width: 16288, height: 5464 })).toHaveLength(3);
    expect(all({ width: 12000, height: 12000 })).toHaveLength(3 * 2);
  });

  it('leaves each piece 1,024 px round it or the picture’s own edge, whatever the size', () => {
    const sides = [1, 2929, 4000, 5740, 8193, 11111, 16384];
    for (const width of sides) {
      for (const height of sides) {
        const pieces = all({ width, height });
        const said = `${width} × ${height}`;
        let covered = 0;
        for (const { core, around } of pieces) {
          covered += core.width * core.height;
          expect(core.width * core.height, said).toBeGreaterThan(0);
          expect(around.width * around.height, said).toBeLessThanOrEqual(
            FILL_CUT.whole,
          );
          for (const [at, end, from, to, length] of [
            [
              core.x,
              core.x + core.width,
              around.x,
              around.x + around.width,
              width,
            ],
            [
              core.y,
              core.y + core.height,
              around.y,
              around.y + around.height,
              height,
            ],
          ]) {
            expect(from, said).toBeGreaterThanOrEqual(0);
            expect(to, said).toBeLessThanOrEqual(length);
            expect(from, said).toBeLessThanOrEqual(
              Math.max(0, at - FILL_CUT.round),
            );
            expect(to, said).toBeGreaterThanOrEqual(
              Math.min(length, end + FILL_CUT.round),
            );
          }
        }
        expect(covered, said).toBe(width * height);
      }
    }
  });

  it('fills where the least round it is clear first, and nothing where nothing is', () => {
    // Four pieces of 10 px, each with 5 px round it at least.
    const size = { width: 40, height: 10 };
    const cut: FillCut = { whole: 200, round: 5 };
    const order = (clear: number[]) =>
      fillPieces(size, clear, cut).map(({ core }) => core.x / 10);
    expect(order([0, 0, 0, 0])).toEqual([]);
    // The third has the first two's clear beside it, the last only its own.
    expect(order([90, 90, 10, 30])).toEqual([3, 2, 1, 0]);
    expect(order([0, 50, 0, 0])).toEqual([1]);
  });

  it('gives each piece the picture as filled so far, what that is beside the picture to be left out, and keeps its own part of what comes back', () => {
    const width = 30;
    const height = 8;
    // Three pieces of 10 px, each in 18 px of the picture.
    const cut: FillCut = { whole: 18 * height, round: 4 };
    const data = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      const y = Math.floor(p / width);
      // The top two rows clear; below them the edge is half there.
      const alpha = y < 2 ? 0.2 : y === 2 ? CLEAR_ALPHA : 1;
      data.set([0.1, 0.2, 1.5, alpha], p * 4);
    }
    const seen: number[] = [];
    const out = filledInPieces(
      { data, width, height },
      (part, hole, avoid) => {
        // The row an earlier piece filled that touches the picture below;
        // the first has none before it.
        expect(avoid).toEqual(
          seen.length
            ? hole.map((v, p) => (Math.floor(p / part.width) === 1 ? 1 - v : 0))
            : undefined,
        );
        seen.push(hole.reduce((sum, v) => sum + v, 0));
        const filled = part.data.slice();
        hole.forEach((v, p) => {
          if (v) filled.set([seen.length, 0, 0, 0.7], p * 4);
        });
        return filled;
      },
      cut,
    );
    // Two rows of each piece's area; what an earlier one filled is clear no
    // more.
    expect(seen).toHaveLength(3);
    expect(seen.reduce((a, b) => a + b, 0)).toBeLessThan(18 * 3 * 2);
    for (let p = 0; p < width * height; p++) {
      const clear = p < 2 * width;
      expect(out[p * 4 + 3]).toBe(1);
      if (clear) expect(out[p * 4]).toBeGreaterThanOrEqual(1);
      else
        expect(out.slice(p * 4, p * 4 + 3)).toEqual(
          data.slice(p * 4, p * 4 + 3),
        );
    }
    // Each core is one piece's.
    for (const x of [0, 10, 20]) {
      const own = new Set(
        Array.from(
          { length: 20 },
          (_, i) => out[((i % 2) * width + x + (i >> 1)) * 4],
        ),
      );
      expect(own.size).toBe(1);
    }
  });

  it('brings what was filled to what is round it once more when every piece is in, not a fill kept whole', () => {
    const width = 30;
    const height = 9;
    const data = new Float32Array(width * height * 4).fill(1);
    // One clear pixel in the first piece and one in the last.
    for (const p of [1 * width + 2, 8 * width + 29]) data[p * 4 + 3] = 0;
    const order: string[] = [];
    const filled = (cut?: FillCut) =>
      filledInPieces(
        { data, width, height },
        (part, hole) => {
          order.push('fill');
          const out = part.data.slice();
          hole.forEach((v, p) => {
            if (v) out.set([0.5, 0.5, 0.5, 1], p * 4);
          });
          return out;
        },
        cut,
        (picture, holes) => {
          order.push('match');
          expect(picture.data[(width + 2) * 4]).toBe(0.5);
          expect(picture.data[(8 * width + 29) * 4]).toBe(0.5);
          // A bit a pixel, 8 × 8 a cell, four cells across.
          const bits = new Uint32Array(2 * 4 * 2);
          bits[0] = 1 << (8 + 2);
          bits[(4 + 3) * 2] = 1 << 5;
          expect(holes).toEqual(bits);
          picture.data[(width + 2) * 4] = 0.25;
        },
      );
    const out = filled({ whole: 18 * height, round: 4 });
    expect(order).toEqual(['fill', 'fill', 'match']);
    expect(out[(width + 2) * 4]).toBe(0.25);
    order.length = 0;
    filled();
    expect(order).toEqual(['fill']);
  });

  it('makes a picture with nothing to fill opaque', () => {
    const data = new Float32Array(16).fill(0.75);
    const out = filledInPieces({ data, width: 2, height: 2 }, () => {
      throw new Error('Nothing to fill.');
    });
    expect([...out]).toEqual([...data].map((v, i) => (i % 4 === 3 ? 1 : v)));
  });
});

describe('the edges of the GPU engine’s levels', () => {
  /** `bowed` as levels, its red past white. */
  const bowedLevels = (width: number, height: number) => {
    const bytes = bowed(width, height);
    return {
      width,
      height,
      data: Float32Array.from(bytes.data, (v, i) =>
        i % 4 === 0 ? v * 1.5 : v,
      ),
    };
  };

  it('warps, crops and fills levels as bytes, unrounded', () => {
    const pano = bowedLevels(200, 100);
    const warped = boundaryWarp(pano, 0.6);
    expect(warped.data).toBeInstanceOf(Float32Array);
    let red = 0;
    for (let i = 0; i < warped.data.length; i += 4) {
      red = Math.max(red, warped.data[i]);
    }
    expect(red).toBeCloseTo(382.5, 3);
    const bytes = boundaryWarp(bowed(200, 100), 0.6);
    let apart = 0;
    for (let i = 0; i < bytes.data.length; i++) {
      if (i % 4 === 0) continue;
      apart = Math.max(apart, Math.abs(bytes.data[i] - warped.data[i]));
    }
    // Bytes round after the columns and again after the rows.
    expect(apart).toBeLessThanOrEqual(1);
    const cropped = cropToFilled(warped);
    expect(cropped.data).toBeInstanceOf(Float32Array);
    expect(cropped.width).toBe(cropToFilled(bytes).width);
    const filled = fillEdges(pano);
    expect(filled.data).toBeInstanceOf(Float32Array);
    expect(filled.data.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  });
});
