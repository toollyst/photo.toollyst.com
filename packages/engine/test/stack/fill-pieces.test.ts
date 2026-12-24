import { describe, expect, it } from 'vitest';
import { markedIn, markFilled } from '../../src/retouch/fill-match';
import {
  inpaintParallel,
  planFill,
  sampledBox,
} from '../../src/retouch/patch-match-parallel';
import { boundsOf, type LevelPixels } from '../../src/retouch/pixels';
import {
  CLEAR_ALPHA,
  type FillCut,
  fillCores,
  filledInPieces,
  filledParallel,
} from '../../src/stack/fill-edges';

/*
 * A panorama's clear filled in pieces (`stack/fill-edges.ts`), in levels
 * (1/255) of red. The sky climbs a level a pixel, so where an earlier
 * piece meets the picture there is a step in it, and a later one that
 * copies its patches from there copies the step into the middle of the
 * sky: a sharp line across it (E-23, docs/build/items/E-23.md).
 */

/** A `width` × `height` sky (0–1 floats), clear at its top: `band` px deep at its left and at its right. */
function skyOf(
  width: number,
  height: number,
  band: [number, number],
  { climb = 1, grain = 3 } = {},
): LevelPixels {
  let state = 11;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const noise = (next() - 0.5) * grain;
      if (y < band[0] + ((band[1] - band[0]) * x) / width) continue;
      const v = climb * y + noise;
      const drift = (25 * x) / width;
      data.set(
        [
          (60 + v + drift) / 255,
          (80 + v * 0.8 + drift) / 255,
          (150 + v * 0.45) / 255,
          1,
        ],
        (y * width + x) * 4,
      );
    }
  }
  return { data, width, height };
}

/** The picture on its side: rows as columns. */
function turned({ data, width, height }: LevelPixels): LevelPixels {
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      out.set(data.subarray(from, from + 4), (x * height + y) * 4);
    }
  }
  return { data: out, width: height, height: width };
}

const meanRed = (
  { data, width }: LevelPixels,
  x: number,
  y: number,
  w: number,
  h: number,
) => {
  let sum = 0;
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) sum += data[(j * width + i) * 4];
  }
  return (sum / (w * h)) * 255;
};

/** Rows of `sky` clear all across from the top, in columns `x` to `x` + `w`. */
function clearRows({ data, width, height }: LevelPixels, x: number, w: number) {
  let rows = 0;
  while (rows < height) {
    for (let i = x; i < x + w; i++) {
      if (data[(rows * width + i) * 4 + 3] >= CLEAR_ALPHA) return rows;
    }
    rows++;
  }
  return rows;
}

/**
 * The sharpest line across the fill of `sky`: of the means of five rows
 * and the next five, 64 columns at a time, the most their difference is
 * outside what is between a flat fill's (0) and the sky's own climb; 16 px
 * from the picture, where the two meet, left out.
 */
function lineAcross(filled: LevelPixels, sky: LevelPixels, climb = 1) {
  let most = 0;
  for (let x = 0; x + 64 <= sky.width; x += 32) {
    const rows = clearRows(sky, x, 64);
    for (let y = 0; y + 10 <= rows - 16; y++) {
      const step =
        meanRed(filled, x, y + 5, 64, 5) - meanRed(filled, x, y, 64, 5);
      most = Math.max(most, step - 5 * climb, -step);
    }
  }
  return most;
}

/** How far the fill steps where two pieces meet at column `x`: ten columns either side, 16 rows at a time. */
function stepAcross(filled: LevelPixels, sky: LevelPixels, x: number) {
  const rows = clearRows(sky, x - 10, 20);
  let most = 0;
  for (let y = 0; y + 16 <= rows; y += 16) {
    const step =
      meanRed(filled, x, y, 10, 16) - meanRed(filled, x - 10, y, 10, 16);
    most = Math.max(most, Math.abs(step));
  }
  return most;
}

describe('a sky filled in pieces has no line across it', () => {
  const fill = (sky: LevelPixels, cut: FillCut, seed: number) => ({
    ...sky,
    data: filledParallel(sky, cut, seed),
  });

  it('in two pieces, and none where they meet', { timeout: 120_000 }, () => {
    const sky = skyOf(480, 240, [48, 48]);
    const cut: FillCut = { whole: (480 * 240 * 3) / 4, round: 43 };
    expect(fillCores(sky, cut).map(({ x }) => x)).toEqual([0, 240]);
    for (const seed of [1, 2]) {
      const filled = fill(sky, cut, seed);
      const line = lineAcross(filled, sky);
      const meeting = stepAcross(filled, sky, 240);
      expect.soft(line, `seed ${seed}: a line across`).toBeLessThan(1);
      expect.soft(meeting, `seed ${seed}: where they meet`).toBeLessThan(1);
    }
  });

  it('in three pieces', { timeout: 120_000 }, () => {
    const sky = skyOf(640, 240, [30, 60]);
    const cut: FillCut = { whole: Math.floor(640 * 240 * 0.54), round: 58 };
    expect(fillCores(sky, cut)).toHaveLength(3);
    expect(lineAcross(fill(sky, cut, 1), sky)).toBeLessThan(1);
  });

  it('in two pieces one below the other', { timeout: 120_000 }, () => {
    const sky = skyOf(480, 240, [48, 48]);
    const cut: FillCut = { whole: (480 * 240 * 3) / 4, round: 43 };
    const side = turned(sky);
    expect(fillCores(side, cut).map(({ y }) => y)).toEqual([0, 240]);
    const filled = turned(fill(side, cut, 1));
    expect(lineAcross(filled, sky)).toBeLessThan(1);
  });
});

describe('a piece leaves the rim of what is filled beside it out', () => {
  /** The areas `picture`'s pieces are given, nothing filled of them but to be opaque. */
  function areasOf(picture: LevelPixels, cut: FillCut) {
    const areas: { area: LevelPixels; hole: Uint8Array; avoid?: Uint8Array }[] =
      [];
    filledInPieces(
      picture,
      (area, hole, avoid) => {
        areas.push({ area, hole, avoid });
        return area.data;
      },
      cut,
    );
    return areas;
  }

  it('its patches’ places drawn from the same box as with nothing left out', () => {
    const [width, height] = [200, 600];
    const cut: FillCut = { whole: (width * height * 3) / 4, round: 50 };
    // Two rows the first piece fills lie at the second's top edge (its area
    // starts at row 150), both beside the picture: all of them is left out.
    const data = new Float32Array(width * height * 4).fill(1);
    const clear = (x: number, y: number) => {
      data[(y * width + x) * 4 + 3] = 0;
    };
    for (let x = 0; x < width; x++) for (const y of [150, 151]) clear(x, y);
    for (let y = 420; y < 580; y++) for (let x = 0; x < 160; x++) clear(x, y);
    const picture = { data, width, height };
    for (const [name, each] of [
      ['one below the other', picture],
      ['side by side', turned(picture)],
    ] as const) {
      const { area, hole, avoid } = areasOf(each, cut)[1];
      const [w, h] = [area.width, area.height];
      expect(avoid?.reduce((sum, v) => sum + v, 0)).toBe(2 * width);
      const box = boundsOf(hole, w, h);
      if (!box) throw new Error('Nothing to fill.');
      const sampled = sampledBox(avoid, w, h);
      const all = { x: 0, y: 0, width: w, height: h };
      expect(sampled).not.toEqual(all);
      const levels = planFill(w, h, box, sampled, true);
      expect(levels.length).toBeGreaterThan(2);
      expect(levels, name).toEqual(planFill(w, h, box, all, true));
    }
  });

  it('but where hardly any of the picture is round it, which would leave it a smear', () => {
    // Grain of 24 levels stands at the left, a thin band clear over it, and
    // the second piece's area is its columns 144 to 320.
    const roughness = (area: LevelPixels, hole: Uint8Array) => {
      const { data, width, height } = area;
      let sum = 0;
      let count = 0;
      for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
          const p = y * width + x;
          if (!hole[p]) continue;
          const at = (q: number) => data[q * 4] * 255;
          sum +=
            (4 * at(p) -
              at(p - 1) -
              at(p + 1) -
              at(p - width) -
              at(p + width)) **
            2;
          count++;
        }
      }
      return Math.sqrt(sum / count);
    };
    for (const [stands, leaves] of [
      [144, false],
      // Without its rim this one would be the smear: a fifth as rough.
      [150, false],
      [164, false],
      [170, true],
    ] as const) {
      const picture = skyOf(320, 120, [8, 8], { climb: 0.3, grain: 24 });
      for (let y = 0; y < 120; y++) {
        const row = y * 320;
        picture.data.fill(0, (row + stands) * 4, (row + 320) * 4);
      }
      const told: string[] = [];
      filledInPieces(
        picture,
        (area, hole, avoid) => {
          const { data, width, height } = area;
          const fill = (options: { avoid?: Uint8Array; match?: boolean }) => ({
            ...area,
            data: inpaintParallel(data, width, height, hole, options),
          });
          const now = fill({ avoid });
          if (told.push(avoid ? 'left out' : 'all of it') === 2) {
            const said = `the picture to column ${stands}`;
            const dark = now.data.filter(
              (v, i) => i % 4 === 0 && hole[i >> 2] && !(v > 0.02),
            );
            expect(dark, said).toHaveLength(0);
            const before = roughness(fill({ match: false }), hole);
            expect(before, said).toBeGreaterThan(10);
            expect(roughness(now, hole) / before, said).toBeGreaterThan(0.9);
          }
          return now.data;
        },
        { whole: 176 * 120, round: 16 },
      );
      expect(told).toEqual(['all of it', leaves ? 'left out' : 'all of it']);
    }
  });

  it('counts what is clear in a box as a pixel at a time does', () => {
    const [width, height] = [61, 45];
    const cellsW = Math.ceil(width / 8);
    const holes = new Uint32Array(cellsW * Math.ceil(height / 8) * 2);
    let state = 5;
    const next = (most: number) => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return (state >> 8) % most;
    };
    const marked = Array.from({ length: width * height }, (_, p) => {
      const on = next(3) > 0;
      if (on) markFilled(holes, cellsW, p % width, Math.floor(p / width));
      return on;
    });
    const boxes = Array.from({ length: 200 }, () => {
      const [x, y] = [next(width), next(height)];
      return {
        x,
        y,
        width: 1 + next(width - x),
        height: 1 + next(height - y),
      };
    });
    for (const box of [{ x: 0, y: 0, width, height }, ...boxes]) {
      let count = 0;
      for (let y = box.y; y < box.y + box.height; y++) {
        for (let x = box.x; x < box.x + box.width; x++) {
          if (marked[y * width + x]) count++;
        }
      }
      expect(markedIn(holes, cellsW, box), JSON.stringify(box)).toBe(count);
    }
  });
});
