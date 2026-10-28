import { boxBlur } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { detailMatchOn, detailMatch as detailOf } from '../src/check/detail';
import { lineBreaksOn, lineBreaks as linesOf } from '../src/check/lines';
import { noiseMatchOn, noiseMatch as noiseOf } from '../src/check/noise';
import { qualityOf } from '../src/check/quality';
import { poolSize, type Runner } from '../src/check/runner';
import {
  isMeasureProblem,
  type MeasureProblem,
  median,
  sortedMiddle,
  sortFloats,
} from '../src/check/scales';
import { judgeWindow, findTells as tellsOf, tellsOn } from '../src/check/tells';
import { startPool } from './measure-pool.mjs';

/** A measure's answer, which must not be a problem. */
function sure<T>(answer: T | MeasureProblem): T {
  if (isMeasureProblem(answer)) throw new Error(answer.problem);
  return answer;
}
const detailMatch = (...given: Parameters<typeof detailOf>) =>
  sure(detailOf(...given));
const noiseMatch = (...given: Parameters<typeof noiseOf>) =>
  sure(noiseOf(...given));
const lineBreaks = (...given: Parameters<typeof linesOf>) =>
  sure(linesOf(...given));
const findTells = (...given: Parameters<typeof tellsOf>) =>
  sure(tellsOf(...given));

// Pictures made in code: a plate with grain (camera noise) and clumps (a
// few pixels across), and a round part of it filled in different ways.

const W = 192;
const H = 192;

/** The same numbers every run. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** About-normal numbers of deviation 1. */
function normal(next: () => number) {
  return () => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += next();
    return s - 6;
  };
}

type Paint = (x: number, y: number) => [number, number, number];

function picture(paint: Paint) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      data.set([...paint(x, y), 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

/** Clumps: lightness a few pixels across, never the same twice. */
const clumps = (x: number, y: number) =>
  22 *
  Math.sin(x / 3.1 + Math.sin(y / 7)) *
  Math.cos(y / 2.7 + Math.sin(x / 5));

/** A camera's noise per pixel and channel, deviation `by` (of 255). */
function grain(by: number, seed = 1) {
  const n = normal(random(seed));
  const values = Float32Array.from({ length: W * H * 3 }, () => n() * by);
  return (x: number, y: number, c: number) => values[(y * W + x) * 3 + c];
}

const noise = grain(5);
const plate: Paint = (x, y) => {
  const v = 120 + clumps(x, y);
  return [v + noise(x, y, 0), v + 8 + noise(x, y, 1), v - 10 + noise(x, y, 2)];
};

/** The round part: centre (96, 96), radius 30. */
const inPart = (x: number, y: number) =>
  (x - 96) ** 2 + (y - 96) ** 2 < 30 ** 2;
const part = Uint8Array.from({ length: W * H }, (_, p) =>
  inPart(p % W, Math.floor(p / W)) ? 255 : 0,
);

/** The plate with its part painted by `fill`. */
const filled = (fill: Paint) =>
  picture((x, y) => (inPart(x, y) ? fill(x, y) : plate(x, y)));

const flatFill: Paint = () => [120, 128, 110];
/** Its clumps without the camera's grain. */
const cleanFill: Paint = (x, y) => {
  const v = 120 + clumps(x, y);
  return [v, v + 8, v - 10];
};
/** Small stamps from four places, overlapping: the clumps and the grain averaged away. */
const stampedFill: Paint = (x, y) => {
  const from = [
    [-40, 0],
    [40, 0],
    [0, -40],
    [0, 40],
  ];
  const sum = [0, 0, 0];
  for (const [dx, dy] of from) {
    const c = plate(
      Math.min(W - 1, Math.max(0, x + dx)),
      Math.min(H - 1, Math.max(0, y + dy)),
    );
    for (let i = 0; i < 3; i++) sum[i] += c[i] / from.length;
  }
  return sum as [number, number, number];
};

describe('detail at each size', () => {
  test('a part filled flat, without clumps or grain, is quieter at both sizes, where it is', () => {
    const match = detailMatch(filled(flatFill), { part });
    for (const size of [match.fine, match.middle]) {
      expect(size.ring).toBeLessThan(0.3);
      expect(size.weak.length).toBeGreaterThan(0);
      const [first] = size.weak;
      // About the part: 0.34–0.66 of the picture.
      expect(first.area.x).toBeGreaterThanOrEqual(0.25);
      expect(first.area.x + first.area.width).toBeLessThanOrEqual(0.75);
    }
  });

  test('a part that keeps the clumps but loses the grain is quieter only in the grain', () => {
    const match = detailMatch(filled(cleanFill), { part });
    expect(match.fine.ring).toBeLessThan(0.6);
    expect(match.middle.ring).toBeGreaterThan(0.8);
    expect(match.middle.weak).toEqual([]);
  });

  test('small stamps from around, averaged, read quieter; the part as it was does not', () => {
    const stamped = detailMatch(filled(stampedFill), { part });
    expect(stamped.fine.ring).toBeLessThan(0.7);
    expect(stamped.fine.weak.length).toBeGreaterThan(0);
    const intact = detailMatch(filled(plate), { part });
    expect(intact.fine.ring).toBeGreaterThan(0.85);
    expect(intact.middle.ring).toBeGreaterThan(0.85);
    expect(intact.fine.weak).toEqual([]);
    expect(intact.middle.weak).toEqual([]);
  });

  test('with the picture before, the part is where they differ and its detail is read against it too', () => {
    const before = picture(plate);
    const match = detailMatch(filled(flatFill), { before });
    expect(match.fine.before).toBeLessThan(0.3);
    expect(match.fine.ring).toBeLessThan(0.3);
  });

  test('compared only with what is around it of its own kind', () => {
    // The left half is a clear sky; the part is in it, filled as clear.
    const sky: Paint = (x, y) => (x < 96 ? [200, 210, 230] : plate(x, y));
    const kinds = Uint16Array.from({ length: W * H }, (_, p) =>
      p % W < 96 ? 1 : 2,
    );
    const skyPart = Uint8Array.from({ length: W * H }, (_, p) => {
      const x = p % W;
      const y = Math.floor(p / W);
      return (x - 60) ** 2 + (y - 96) ** 2 < 24 ** 2 ? 255 : 0;
    });
    const byKind = detailMatch(picture(sky), { part: skyPart, kinds });
    // Against the sky around it, a clear sky is not quieter.
    expect(byKind.fine.weak).toEqual([]);
    expect(byKind.middle.weak).toEqual([]);
  });

  test('what the halo, seam and flattening check missed: taking away a smooth thing and filling it quieter', () => {
    // Before: a smooth dark thing (a coat) on the plate; after: the plate's
    // color without its detail where it stood.
    const before = filled(() => [40, 40, 45]);
    const after = filled(flatFill);
    const quality = qualityOf(after, before);
    expect(quality.flattened).toEqual([]);
    expect(quality.seam).toEqual([]);
    expect(detailMatch(after, { part }).fine.weak.length).toBeGreaterThan(0);
  });
});

describe('noise', () => {
  test('a part without the camera’s grain is cleaner than around it, channel by channel', () => {
    const match = noiseMatch(filled(cleanFill), part);
    expect(match.around?.g).toBeGreaterThan(3 / 255);
    expect(match.ratio?.mean).toBeLessThan(0.3);
    expect(match.ratio?.r).toBeLessThan(0.3);
  });

  test('the part as it was has the same noise', () => {
    const match = noiseMatch(filled(plate), part);
    expect(match.ratio?.mean).toBeGreaterThan(0.8);
    expect(match.ratio?.mean).toBeLessThan(1.25);
  });

  test('a part with noise of its own is noisier', () => {
    const loud = grain(14, 7);
    const match = noiseMatch(
      filled((x, y) => {
        const v = 120 + clumps(x, y);
        return [
          v + loud(x, y, 0),
          v + 8 + loud(x, y, 1),
          v - 10 + loud(x, y, 2),
        ];
      }),
      part,
    );
    expect(match.ratio?.mean).toBeGreaterThan(2);
  });

  test('a picture all texture has no flat pixels to read, and says so', () => {
    const rough: Paint = (x, y) => {
      const v = 120 + 4 * clumps(x, y);
      return [v + noise(x, y, 0), v + noise(x, y, 1), v + noise(x, y, 2)];
    };
    const match = noiseMatch(picture(rough), part);
    expect(match.ratio).toBeNull();
    expect(match.why).toMatch(/too few flat pixels/);
  });

  test('nothing around with noise to compare with is said, not a ratio', () => {
    const clean = noiseMatch(filled(flatFill), part);
    expect(clean.ratio).not.toBeNull();
    const still = noiseMatch(picture(flatFill), part);
    expect(still.ratio).toBeNull();
    expect(still.why).toBe('no noise to measure');
    // A clipped surround holds no noise: left out, not read as clean.
    const blownAround = noiseMatch(
      picture((x, y) => (inPart(x, y) ? plate(x, y) : [255, 255, 255])),
      part,
    );
    expect(blownAround.ratio).toBeNull();
    expect(blownAround.why).toBe('too few flat pixels around the part');
  });
});

describe('lines through a part', () => {
  const fine = grain(3, 3);
  /** The part the line goes through: centre (104, 92), radius 22. */
  const inLinePart = (x: number, y: number) =>
    (x - 104) ** 2 + (y - 92) ** 2 < 22 ** 2;
  /** A dark line across the plate, 3 px wide, from (0, 40) falling 0.5 a pixel; `shift` pixels lower past x 116 (inside the part, which it leaves at about x 124), none past it when `cut`; none in the part when `gone`. */
  const line =
    (options: { gone?: boolean; shift?: number; cut?: boolean } = {}): Paint =>
    (x, y) => {
      const base = 150 + fine(x, y, 0);
      const past = x > 116;
      if (options.cut && past) return [base, base, base];
      const centre = 40 + x * 0.5 + (past ? (options.shift ?? 0) : 0);
      const on = Math.abs(y - centre) < 1.6;
      if (on && !(options.gone && inLinePart(x, y))) return [40, 40, 40];
      return [base, base, base];
    };
  const linePart = Uint8Array.from({ length: W * H }, (_, p) =>
    inLinePart(p % W, Math.floor(p / W)) ? 255 : 0,
  );

  test('a line that goes on through is fine', () => {
    expect(lineBreaks(picture(line()), linePart)).toEqual([]);
  });

  test('one that comes out shifted is said, by how much across it', () => {
    // 5 px down is 4.47 px across a line falling 0.5 a pixel.
    const breaks = lineBreaks(picture(line({ shift: 5 })), linePart);
    expect(breaks).toHaveLength(1);
    expect(breaks[0].kind).toBe('shifted');
    expect(breaks[0].offset).toBeGreaterThanOrEqual(4);
    expect(breaks[0].offset).toBeLessThanOrEqual(5);
    expect(breaks[0].angle).toBeGreaterThan(20);
    expect(breaks[0].angle).toBeLessThan(33);
    // Further than the near band (10.7 px across) is shifted too, not an end.
    const far = lineBreaks(picture(line({ shift: 12 })), linePart);
    expect(far.map((each) => each.kind)).toEqual(['shifted']);
    expect(far[0].offset).toBeGreaterThanOrEqual(10);
    expect(far[0].offset).toBeLessThanOrEqual(11.5);
    // Under two pixels is the same line.
    expect(lineBreaks(picture(line({ shift: 1 })), linePart)).toEqual([]);
  });

  test('one gone inside but there on both sides is missing', () => {
    const breaks = lineBreaks(picture(line({ gone: true })), linePart);
    expect(breaks.map((each) => each.kind)).toEqual(['missing']);
  });

  test('one that goes in and does not come out where the picture goes on ends', () => {
    const breaks = lineBreaks(picture(line({ cut: true })), linePart);
    expect(breaks.map((each) => each.kind)).toEqual(['ends']);
  });

  test('through a part at the picture’s edge, what runs out of the picture is not said', () => {
    // A part the bottom edge cuts (centre 6 px above it, radius 22) and
    // a dark line 3 px wide, its sides soft, through the centre at
    // `angle`°, `shift` px across past 4 px beyond it. The pixels at the
    // border are read from the border repeated: an edge read from them
    // leans, and where it may have gone past them it is not seen.
    const atEdge = Uint8Array.from({ length: W * H }, (_, p) =>
      ((p % W) - 96) ** 2 + (Math.floor(p / W) - (H - 6)) ** 2 < 22 ** 2
        ? 255
        : 0,
    );
    const crossing = (angle: number, shift: number) =>
      picture((x, y) => {
        const r = (angle * Math.PI) / 180;
        const [dx, dy] = [x - 96, y - (H - 6)];
        const t = dx * Math.cos(r) + dy * Math.sin(r);
        const across =
          dy * Math.cos(r) - dx * Math.sin(r) - (t > 4 ? shift : 0);
        const c = Math.min(1, Math.max(0, 2 - Math.abs(across)));
        const v = (150 + fine(x, y, 0)) * (1 - c) + 40 * c;
        return [v, v, v];
      });
    expect(lineBreaks(crossing(0, 0), atEdge)).toEqual([]);
    const shifted = lineBreaks(crossing(0, 3), atEdge);
    expect(shifted.map((each) => each.kind)).toEqual(['shifted']);
    expect(shifted[0].offset).toBeGreaterThanOrEqual(2.5);
    expect(shifted[0].offset).toBeLessThanOrEqual(3.5);
    // Out of the picture 30 px past the centre: not an end.
    expect(lineBreaks(crossing(12, 3), atEdge)).toEqual([]);
    // The edge of something dark below, running out of the picture just
    // past the part: not shifted.
    const below = picture((x, y) => {
      const v = 150 + fine(x, y, 0);
      return y > H - 2 + (x - 96) * 0.05 ? [40, 40, 40] : [v, v, v];
    });
    expect(lineBreaks(below, atEdge)).toEqual([]);
  });

  /**
   * Rows of dark lines 12 px apart, rising 0.25 a pixel (14°), like
   * bricks or stairs; past x 96 the row through the part's middle is
   * `row(x)` px lower, or gone where it is null.
   */
  const stripes = (row: (x: number) => number | null) =>
    picture((x, y) => {
      const along = y - x * 0.25 - 4;
      const k = Math.round(along / 12);
      let off = along - k * 12;
      if (k === 6 && x > 96) {
        const moved = row(x);
        if (moved === null)
          return [150, 150, 150].map((v, c) => v + noise(x, y, c)) as [
            number,
            number,
            number,
          ];
        off -= moved;
      }
      const v = Math.abs(off) < 1.3 ? 50 : 150;
      return [v + noise(x, y, 0), v + noise(x, y, 1), v + noise(x, y, 2)];
    });

  // A 2560 px picture, plain grey (150) with grain, and a part 600 px
  // across in its middle (a ring of 128 px, so a line's sides are read
  // 300–428 px from the part's middle). Only round the part is painted:
  // nothing further is read.
  const size = 2560;
  const middle = 1280;
  const painted = middle - 520;
  let sweepPicture: { plain: Uint8ClampedArray; round: Uint8Array } | null =
    null;
  const sweepPlain = () => {
    if (sweepPicture) return sweepPicture;
    const fine = grain(4, 21);
    const plain = new Uint8ClampedArray(size * size * 4);
    const round = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = y * size + x;
        const v = 150 + fine(x % W, y % H, 0);
        plain[p * 4] = v;
        plain[p * 4 + 1] = v;
        plain[p * 4 + 2] = v;
        plain[p * 4 + 3] = 255;
        if ((x - middle) ** 2 + (y - middle) ** 2 < 300 ** 2) round[p] = 255;
      }
    }
    sweepPicture = { plain, round };
    return sweepPicture;
  };
  /**
   * A line `dark` (of 255) through the part's middle, or a quarter or
   * half a pixel off it (so its sides cross the pixels at every phase),
   * at each of `angles`, each of `wides` px wide, its sides soft (a part
   * of a pixel covered); `shift` px across past 40 px beyond the middle,
   * or not. What was said wrong (a break of a line that goes on; not one
   * break, shifted, its direction within a degree, of one that is
   * shifted), and how far each shift was read from what it is.
   */
  const sweep = (angles: number[], wides: number[], dark: number) => {
    const { plain, round } = sweepPlain();
    const data = plain.slice();
    const lines: number[] = [];
    const wrong: string[] = [];
    const errors: number[] = [];
    for (const wide of wides) {
      for (const angle of angles) {
        const along = [Math.cos(angle / 57.29578), Math.sin(angle / 57.29578)];
        for (const off of [0, 0.25, 0.5]) {
          for (const shift of [0, 2.5]) {
            // The last line's pixels back as they were, then this one's.
            for (const i of lines) data.set(plain.subarray(i, i + 3), i);
            lines.length = 0;
            for (let y = painted; y < size - painted; y++) {
              for (let x = painted; x < size - painted; x++) {
                const [dx, dy] = [x - middle, y - middle];
                const t = dx * along[0] + dy * along[1];
                const across =
                  dy * along[0] - dx * along[1] - off - (t > 40 ? shift : 0);
                const c = Math.min(
                  1,
                  Math.max(0, (wide + 1) / 2 - Math.abs(across)),
                );
                if (!c) continue;
                const i = (y * size + x) * 4;
                const v = plain[i] * (1 - c) + dark * c;
                data[i] = v;
                data[i + 1] = v;
                data[i + 2] = v;
                lines.push(i);
              }
            }
            const breaks = lineBreaks(
              { width: size, height: size, data },
              round,
            );
            const name = `${wide} px ${angle}° +${off} shift ${shift}`;
            const turn = Math.abs((breaks[0]?.angle ?? 0) - angle);
            if (shift === 0) {
              if (breaks.length)
                wrong.push(`${name}: ${JSON.stringify(breaks)}`);
            } else if (
              breaks.length !== 1 ||
              breaks[0].kind !== 'shifted' ||
              // Its direction, 0–179°, within a degree (179 is a degree
              // from 0).
              !(breaks[0].angle >= 0 && breaks[0].angle < 180) ||
              Math.min(turn, 180 - turn) > 1
            ) {
              wrong.push(`${name}: ${JSON.stringify(breaks)}`);
            } else {
              errors.push(Math.abs((breaks[0].offset ?? 0) - shift));
            }
          }
        }
      }
    }
    const max = Math.max(...errors);
    const mean = errors.reduce((sum, e) => sum + e, 0) / errors.length;
    return { wrong, max, mean };
  };
  const degrees = (from: number, to: number, step: number) =>
    Array.from(
      { length: Math.floor((to - from) / step) + 1 },
      (_, i) => from + i * step,
    );

  test('through a part 600 px across, at 0–45°, a line goes on or is shifted by what it is', () => {
    // 3 or 5 px wide, 110 levels darker than the grey, a degree apart.
    const { wrong, max, mean } = sweep(degrees(0, 45, 1), [3, 5], 40);
    expect(wrong).toEqual([]);
    // Read within 0.3 px of the shift, and 0.08 on average (the
    // centroid of three pixels read up to 1.8, and 0.14 on average).
    expect(max).toBeLessThanOrEqual(0.3);
    expect(mean).toBeLessThanOrEqual(0.08);
  }, 600_000);

  test('steeper, at 46–179°, the same', () => {
    // 3 px wide, 110 levels darker, every 7°.
    const { wrong, max, mean } = sweep(degrees(46, 179, 7), [3], 40);
    expect(wrong).toEqual([]);
    expect(max).toBeLessThanOrEqual(0.3);
    expect(mean).toBeLessThanOrEqual(0.08);
  }, 600_000);

  test('only 25 levels darker, the same, a little less exactly', () => {
    // Every 3°. Where the flank's strength is under the least an edge
    // is, the place is the three's weighted middle instead of the top
    // of a curve through them, a sixth of a pixel apart: 0.6 px at most
    // and 0.18 on average.
    const { wrong, max, mean } = sweep(degrees(0, 45, 3), [3, 5], 125);
    expect(wrong).toEqual([]);
    expect(max).toBeLessThanOrEqual(0.61);
    expect(mean).toBeLessThanOrEqual(0.2);
  }, 600_000);

  test('in rows of lines, the next row is not the line going on', () => {
    expect(
      lineBreaks(
        stripes(() => 0),
        part,
      ),
    ).toEqual([]);
    const ends = lineBreaks(
      stripes(() => null),
      part,
    );
    expect(ends.map((each) => each.kind)).toEqual(['ends']);
    expect(ends[0].angle).toBe(14);
    const shifted = lineBreaks(
      stripes(() => 3),
      part,
    );
    expect(shifted.map((each) => each.kind)).toEqual(['shifted']);
    expect(shifted[0].offset).toBeGreaterThanOrEqual(2.5);
    expect(shifted[0].offset).toBeLessThanOrEqual(3.5);
  });
});

/** The JPEG's tables (Annex K) for brightness and color. */
const LUMA = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16,
  24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109,
  103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];
const CHROMA = Array.from({ length: 64 }, (_, i) => {
  const [u, v] = [i % 8, Math.floor(i / 8)];
  const corner = [
    [17, 18, 24, 47],
    [18, 21, 26, 66],
    [24, 26, 56, 99],
    [47, 66, 99, 99],
  ];
  return u < 4 && v < 4 ? corner[v][u] : 99;
});
const COS = Array.from({ length: 64 }, (_, i) => {
  const [x, u] = [i % 8, Math.floor(i / 8)];
  return (
    Math.cos(((2 * x + 1) * u * Math.PI) / 16) * (u ? 0.5 : Math.SQRT1_2 / 2)
  );
});

/**
 * A picture saved as a JPEG of `quality` (to YCbCr, each 8 × 8 cell's DCT
 * rounded to the tables scaled as libjpeg does, and back), its cells from
 * `(dx, dy)`: the grid a camera or an editor leaves, as strong as the
 * picture's content makes it.
 */
function jpeg(
  {
    width,
    height,
    data,
  }: { width: number; height: number; data: Uint8ClampedArray },
  quality: number,
  dx = 0,
  dy = 0,
) {
  const scale = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  const step = (table: number[]) =>
    table.map((v) => Math.max(1, Math.floor((v * scale + 50) / 100)));
  const tables = [step(LUMA), step(CHROMA), step(CHROMA)];
  const planes = [0, 1, 2].map(() => new Float64Array(width * height));
  for (let p = 0; p < width * height; p++) {
    const [r, g, b] = [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]];
    planes[0][p] = 0.299 * r + 0.587 * g + 0.114 * b - 128;
    planes[1][p] = -0.168736 * r - 0.331264 * g + 0.5 * b;
    planes[2][p] = 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
  const at = (x: number, y: number) =>
    Math.min(height - 1, Math.max(0, y)) * width +
    Math.min(width - 1, Math.max(0, x));
  // A cell's values and its frequencies, `[row × 8 + column]`.
  const cell = new Float64Array(64);
  const mid = new Float64Array(64);
  const freq = new Float64Array(64);
  for (let y0 = -dy; y0 < height; y0 += 8) {
    for (let x0 = -dx; x0 < width; x0 += 8) {
      planes.forEach((plane, c) => {
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++)
            cell[y * 8 + x] = plane[at(x0 + x, y0 + y)];
        }
        // Across, then down; each rounded to its step; then back.
        for (let y = 0; y < 8; y++) {
          for (let u = 0; u < 8; u++) {
            let sum = 0;
            for (let x = 0; x < 8; x++) sum += cell[y * 8 + x] * COS[u * 8 + x];
            mid[y * 8 + u] = sum;
          }
        }
        for (let v = 0; v < 8; v++) {
          for (let u = 0; u < 8; u++) {
            let sum = 0;
            for (let y = 0; y < 8; y++) sum += mid[y * 8 + u] * COS[v * 8 + y];
            const q = tables[c][v * 8 + u];
            freq[v * 8 + u] = Math.round(sum / q) * q;
          }
        }
        for (let y = 0; y < 8; y++) {
          for (let u = 0; u < 8; u++) {
            let sum = 0;
            for (let v = 0; v < 8; v++) sum += freq[v * 8 + u] * COS[v * 8 + y];
            mid[y * 8 + u] = sum;
          }
        }
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            let sum = 0;
            for (let u = 0; u < 8; u++) sum += mid[y * 8 + u] * COS[u * 8 + x];
            const [px, py] = [x0 + x, y0 + y];
            if (px >= 0 && py >= 0 && px < width && py < height) {
              plane[py * width + px] = sum;
            }
          }
        }
      });
    }
  }
  const out = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    const [l, cb, cr] = [planes[0][p] + 128, planes[1][p], planes[2][p]];
    out[p * 4] = l + 1.402 * cr;
    out[p * 4 + 1] = l - 0.344136 * cb - 0.714136 * cr;
    out[p * 4 + 2] = l + 1.772 * cb;
    out[p * 4 + 3] = 255;
  }
  return { width, height, data: out };
}

/** The side of the JPEG boards. */
const S = 512;
const sceneGrain = (() => {
  const n = normal(random(21));
  return Float32Array.from({ length: S * S * 3 }, () => n());
})();

/**
 * A board for the JPEG grid: a clear sky in the top left (a soft gradient,
 * light grain), ground of two textures elsewhere (clumps, the camera's
 * grain); `paint` may change a pixel.
 */
function ground(
  paint: (
    x: number,
    y: number,
    v: [number, number, number],
  ) => [number, number, number] = (_x, _y, v) => v,
) {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = (y * S + x) * 3;
      const sky = x < S / 2 && y < S / 2;
      const v = sky
        ? 185 + (y / S) * 30
        : 120 + clumps(x, y) * (x < S / 2 ? 0.6 : 1.2);
      const by = sky ? 3 : 5;
      const rgb = paint(x, y, [
        v + sceneGrain[k] * by,
        v + 6 + sceneGrain[k + 1] * by,
        v + (sky ? 20 : -10) + sceneGrain[k + 2] * by,
      ]);
      data.set([...rgb, 255], (y * S + x) * 4);
    }
  }
  return { width: S, height: S, data };
}

/** `into` with the square of `from` from `at` px, `size` across (300–428 px), pasted in. */
function pasted(
  into: { width: number; height: number; data: Uint8ClampedArray },
  from: { data: Uint8ClampedArray },
  at = 300,
  size = 128,
) {
  const data = Uint8ClampedArray.from(into.data);
  for (let y = at; y < at + size; y++) {
    const i = (y * S + at) * 4;
    data.set(from.data.subarray(i, i + size * 4), i);
  }
  return { width: S, height: S, data };
}

describe('finding where it was touched, from the picture alone', () => {
  test('a JPEG as it was shows nothing, at quality 85, 90 and 95', () => {
    for (const quality of [85, 90, 95]) {
      const tells = findTells(jpeg(ground(), quality));
      if (quality < 95) {
        expect(tells.grid).not.toBeNull();
        expect(tells.notJudged.grid).toBeUndefined();
      } else {
        // Too faint to hold: not judged, and it says so.
        expect(tells.grid).toBeNull();
        expect(tells.notJudged.grid).toMatch(/no JPEG grid/);
      }
      expect(tells.places).toEqual([]);
    }
  });

  test('a part without the camera’s grain is found by its noise, where it is', () => {
    const tells = findTells(
      picture((x, y) => (inPart(x, y) ? cleanFill(x, y) : plate(x, y))),
    );
    expect(tells.places.length).toBeGreaterThan(0);
    const [first] = tells.places;
    expect(first.by).toContain('noise');
    expect(first.area.x).toBeGreaterThanOrEqual(0.15);
    expect(first.area.x + first.area.width).toBeLessThanOrEqual(0.85);
  });

  test('a part pasted without the grid, or with it out of step, is found by it, where it is', () => {
    const raw = ground();
    for (const quality of [85, 90]) {
      const saved = jpeg(raw, quality);
      for (const from of [raw, jpeg(raw, quality, 3, 5)]) {
        const { places } = findTells(pasted(saved, from));
        expect(places).toHaveLength(1);
        const [{ area, by }] = places;
        expect(by).toContain('grid');
        // The paste is 0.59–0.84 each way.
        for (const [start, size] of [
          [area.x, area.width],
          [area.y, area.height],
        ]) {
          expect(start).toBeLessThanOrEqual(0.625);
          expect(start + size).toBeGreaterThanOrEqual(0.8);
          expect(start + size).toBeLessThanOrEqual(0.9);
        }
      }
    }
  });

  test('the least pastes the grid finds where it is clear: 96 px in a window, 123 px anywhere', () => {
    // Windows start every 64 px: 96 px from 336 is in the one from 320
    // (56 % of it); 123 px from 290 (34 past a start, the worst place)
    // covers 94 px of the best each way (53 %).
    const raw = ground();
    const saved = jpeg(raw, 85);
    for (const [at, size] of [
      [336, 96],
      [290, 123],
    ]) {
      for (const from of [raw, jpeg(raw, 85, 3, 5)]) {
        const { places } = findTells(pasted(saved, from, at, size));
        expect(places).toHaveLength(1);
        const [{ area, by }] = places;
        expect(by).toContain('grid');
        // Where the paste is, a window round.
        for (const [start, length] of [
          [area.x, area.width],
          [area.y, area.height],
        ]) {
          expect(start * S).toBeLessThanOrEqual(at);
          expect(start * S).toBeGreaterThanOrEqual(at - 128);
          expect((start + length) * S).toBeGreaterThanOrEqual(at + size - 64);
          expect((start + length) * S).toBeLessThanOrEqual(at + size + 128);
        }
      }
    }
  });

  test('a window is judged only against neighbours whose grid is surely there', () => {
    const judge = (lead: number, leads: number[], error: number) =>
      judgeWindow(
        { lead, error: 0.1 },
        Float32Array.from(leads),
        new Float32Array(leads.length).fill(error),
        3,
      );
    const around = [1, 1.2, 0.8, 1.1, 0.9];
    // Sure neighbours (each 1 ± 0.1): a window far under them lost it all.
    expect(judge(-10, around, 0.1)).toEqual({ sure: true, lost: 100 });
    expect(judge(1, around, 0.1)).toEqual({ sure: true, lost: 0 });
    // Unsure ones (each 1 ± 1, their median 1 ± 0.56): even a window far
    // under them is not judged, nor is a quiet one.
    expect(judge(-10, around, 1)).toBeNull();
    expect(judge(0, around, 1)).toBeNull();
    // Under four neighbours is too few to say.
    expect(judge(-10, around.slice(0, 3), 0.1)).toBeNull();
    // Sure there, but too faint for a window losing it all to be sure.
    expect(judge(0, [0.25, 0.3, 0.2, 0.27], 0.05)).toEqual({
      sure: false,
      lost: 0,
    });
  });

  test('a grid too faint for a paste to show by losing it says so', () => {
    // Ground all clumps and grain at quality 93: the picture's grid is
    // just sure, no window's.
    const busy = ground((x, y) => {
      const k = (y * S + x) * 3;
      const v = 120 + clumps(x, y);
      return [
        v + sceneGrain[k] * 4.5,
        v + 6 + sceneGrain[k + 1] * 4.5,
        v - 10 + sceneGrain[k + 2] * 4.5,
      ];
    });
    const tells = findTells(jpeg(busy, 93));
    expect(tells.grid).not.toBeNull();
    expect(tells.gridJudged).toBe(0);
    expect(tells.notJudged.grid).toMatch(/too faint/);
    expect(tells.places).toEqual([]);
    // Where it is clear, all of it is judged.
    const clear = findTells(jpeg(ground(), 90));
    expect(clear.gridJudged).toBe(1);
    expect(clear.notJudged.grid).toBeUndefined();
  });

  test('a picture with no grid says none, and that it was not judged', () => {
    const tells = findTells(picture(plate));
    expect(tells.grid).toBeNull();
    expect(tells.gridJudged).toBeNull();
    expect(tells.notJudged.grid).toMatch(/no JPEG grid/);
  });

  test('bytes that are not the picture’s size are a problem, not a reading', () => {
    const short = {
      width: W,
      height: H,
      data: new Uint8ClampedArray(W * H * 3),
    };
    expect(tellsOf(short)).toEqual({
      problem: "the picture's bytes are not its size",
    });
  });
});

describe('the numbers a measure gives, held', () => {
  // What the measures give on two boards, as they gave it when their
  // passes were made faster: work on their speed keeps every number. The
  // first a JPEG with a square pasted without its grid (the grid's
  // windows, the blocks' noise and detail by kind, a part's noise and
  // detail); the second the same with pixels clipped and pixels under
  // half opaque about it (what is read and weighed without them).
  test('on a JPEG with a paste, and with pixels left out', () => {
    const saved = pasted(jpeg(ground(), 90), ground());
    const holed = {
      ...saved,
      data: Uint8ClampedArray.from(saved.data, (v, i) =>
        i % 4 === 3
          ? Math.floor(i / 4) % 53 === 0
            ? 40
            : v
          : Math.floor(i / 4) % 71 === 0
            ? 255
            : v,
      ),
    };
    const kinds = Uint16Array.from({ length: S * S }, (_, p) =>
      p % S < S / 2 && p < (S * S) / 2 ? 1 : 2,
    );
    const square = Uint8Array.from({ length: S * S }, (_, p) =>
      p % S >= 300 && p % S < 428 && p >= 300 * S && p < 428 * S ? 255 : 0,
    );
    const got = [saved, holed].map((board) => ({
      tells: findTells(board, { kinds }),
      detail: detailMatch(board, { kinds }),
      part: detailMatch(board, { part: square }),
      noise: noiseMatch(board, square),
    }));
    expect(got).toEqual([
      {
        tells: {
          places: [
            {
              area: { x: 0.625, y: 0.625, width: 0.25, height: 0.25 },
              amount: 89,
              by: ['grid'],
            },
            {
              area: { x: 0.375, y: 0.563, width: 0.125, height: 0.188 },
              amount: 49,
              by: ['detail'],
            },
            {
              area: { x: 0.313, y: 0.313, width: 0.125, height: 0.188 },
              amount: 84,
              by: ['detail'],
            },
          ],
          grid: { x: 0, y: 0, strength: 0.17 },
          gridJudged: 0.97,
          notJudged: {},
        },
        detail: {
          fine: {
            ring: null,
            before: null,
            weak: [
              {
                area: { x: 0.406, y: 0.438, width: 0.031, height: 0.031 },
                amount: 42,
              },
              {
                area: { x: 0.406, y: 0.656, width: 0.031, height: 0.031 },
                amount: 44,
              },
            ],
          },
          middle: {
            ring: null,
            before: null,
            weak: [
              {
                area: { x: 0.375, y: 0.563, width: 0.125, height: 0.125 },
                amount: 49,
              },
              {
                area: { x: 0.313, y: 0.313, width: 0.063, height: 0.063 },
                amount: 94,
              },
            ],
          },
        },
        part: {
          fine: { ring: 1.59, before: null, weak: [] },
          middle: { ring: 1.12, before: null, weak: [] },
        },
        noise: {
          inside: { r: 0.019, g: 0.02, b: 0.02 },
          around: { r: 0.007, g: 0.006, b: 0.007 },
          ratio: { r: 2.852, g: 3.21, b: 2.96, mean: 3.007 },
        },
      },
      {
        tells: {
          places: [
            {
              area: { x: 0.375, y: 0.563, width: 0.125, height: 0.188 },
              amount: 45,
              by: ['detail'],
            },
            {
              area: { x: 0.313, y: 0.313, width: 0.125, height: 0.125 },
              amount: 85,
              by: ['detail'],
            },
          ],
          grid: { x: 0, y: 0, strength: 0.16 },
          gridJudged: 0.69,
          notJudged: {},
        },
        detail: {
          fine: { ring: null, before: null, weak: [] },
          middle: {
            ring: null,
            before: null,
            weak: [
              {
                area: { x: 0.375, y: 0.563, width: 0.125, height: 0.125 },
                amount: 45,
              },
              {
                area: { x: 0.313, y: 0.313, width: 0.063, height: 0.063 },
                amount: 85,
              },
            ],
          },
        },
        part: {
          fine: { ring: 2.64, before: null, weak: [] },
          middle: { ring: 1.13, before: null, weak: [] },
        },
        noise: {
          inside: { r: 0.02, g: 0.02, b: 0.02 },
          around: { r: 0.007, g: 0.006, b: 0.007 },
          ratio: { r: 2.879, g: 3.138, b: 2.898, mean: 2.972 },
        },
      },
    ]);
  });

  /** A line: its angle, width, `shift` px across past 8 px beyond the point (x, y) it is drawn through, and how dark (a level, or negative: that many levels darker). */
  type Line = [number, number, number, number, number, number];
  /** The JPEG board with `lines` drawn, their sides soft: over a grey with grain of their own, or into the board's clumps (`onClumps`). */
  const lined = (lines: Line[], onClumps = false) =>
    ground((x, y, v) => {
      const k = (y * S + x) * 3;
      let out = onClumps
        ? v
        : ([0, 1, 2].map((c) => 150 + 4 * sceneGrain[k + c]) as [
            number,
            number,
            number,
          ]);
      for (const [angle, wide, shift, dark, cx, cy] of lines) {
        const r = (angle * Math.PI) / 180;
        const [dx, dy] = [x - cx, y - cy];
        const t = dx * Math.cos(r) + dy * Math.sin(r);
        const across =
          dy * Math.cos(r) - dx * Math.sin(r) - (t > 8 ? shift : 0);
        const c = Math.min(1, Math.max(0, (wide + 1) / 2 - Math.abs(across)));
        out = out.map((each) =>
          dark < 0 ? each + dark * c : each * (1 - c) + dark * c,
        ) as [number, number, number];
      }
      return out;
    });
  /** The square the lines go through: 300–428 px, on the coarser clumps. */
  const square = Uint8Array.from({ length: S * S }, (_, p) =>
    p % S >= 300 && p % S < 428 && p >= 300 * S && p < 428 * S ? 255 : 0,
  );

  test('the lines through a part, and where', () => {
    // Each pair far enough apart not to cross round the square. One
    // board: 3 px at 8° shifted 3 px, and 5 px at 14° going on. The other,
    // steep: 3 px at 71° shifted 4.5 px, and 3 px at 79°, 25 levels
    // darker, shifted 3 px.
    const boards: Line[][] = [
      [
        [8, 3, 3, 40, 364, 330],
        [14, 5, 0, 40, 364, 400],
      ],
      [
        [71, 3, 4.5, 40, 330, 364],
        [79, 3, 3, -25, 400, 364],
      ],
    ];
    const got = boards.map((lines) => lineBreaks(lined(lines), square));
    expect(got).toEqual([
      [
        {
          kind: 'shifted',
          angle: 8,
          from: { x: 0.586, y: 0.624 },
          to: { x: 0.833, y: 0.664 },
          offset: 3,
        },
      ],
      [
        {
          kind: 'shifted',
          angle: 71,
          from: { x: 0.674, y: 0.834 },
          to: { x: 0.597, y: 0.584 },
          offset: 4.6,
        },
        {
          kind: 'shifted',
          angle: 79,
          from: { x: 0.796, y: 0.835 },
          to: { x: 0.753, y: 0.584 },
          offset: 2.8,
        },
      ],
    ]);
  });

  test('drawn into the clumps, a line that goes on is not said to be broken', () => {
    // Where the clumps (as deep as 26 levels) put a line's edge, its
    // sides a ring's reach long read its slope only roughly, and over the
    // square that was taken for a shift; and a faint line not quite found
    // on one side was taken to end. Those going on say nothing; the
    // shifted ones still show.
    for (const line of [
      [14, 5, 0, 40, 364, 400],
      [8, 3, 0, 40, 364, 330],
      [71, 3, 0, 40, 330, 364],
      [79, 3, 0, -25, 400, 364],
    ] as Line[]) {
      expect(lineBreaks(lined([line], true), square)).toEqual([]);
    }
    for (const line of [
      [8, 3, 3, 40, 364, 330],
      [71, 3, 4.5, 40, 330, 364],
    ] as Line[]) {
      const [broken] = lineBreaks(lined([line], true), square);
      expect(broken).toMatchObject({ kind: 'shifted', angle: line[0] });
    }
  });
});

describe('lines at random, how often a break is said', () => {
  // Seeded lines at random angles and places through a part, each drawn
  // going on, and shifted 3 and 5 px across past where it is drawn
  // through; 3 px wide, 40 or 70 levels darker, their sides soft. On each
  // ground: a grey with grain (4) and an 8 px grid a level or two deep
  // (`clean`), that with clumps (±11, ±22: `clumps half`, `clumps`), the
  // part round, 160 px across, in a picture 640 × 480; and drawn into the
  // JPEG board's coarser clumps (±26, grain 5) through its square, 128 px
  // (`board`). The rates are held, not chosen lines: a line going on is
  // said broken (any kind) at most once in fifty on every ground; a
  // shifted one is never said to be another kind; a shift of 3 px is
  // found nine times in ten on the board and the half clumps (the board's
  // faint line, a known limit, below), every time on the grey.
  const LINES = 40;
  const DARK = [40, 70];
  type Ground = 'clean' | 'clumps half' | 'clumps' | 'board';
  /** How much of a pixel at (x, y) a line covers: 3 px wide at `angle` through (cx, cy), `shift` px across past it. */
  const cover = (
    x: number,
    y: number,
    [angle, cx, cy]: number[],
    shift: number,
  ) => {
    const r = (angle * Math.PI) / 180;
    const [dx, dy] = [x - cx, y - cy];
    const t = dx * Math.cos(r) + dy * Math.sin(r);
    const across = dy * Math.cos(r) - dx * Math.sin(r) - (t > 0 ? shift : 0);
    return Math.min(1, Math.max(0, 2 - Math.abs(across)));
  };
  const fine = grain(4, 21);
  const width = 640;
  const height = 480;
  const round = Uint8Array.from({ length: width * height }, (_, p) =>
    ((p % width) - 320) ** 2 + (Math.floor(p / width) - 240) ** 2 < 80 ** 2
      ? 255
      : 0,
  );
  const square = Uint8Array.from({ length: S * S }, (_, p) =>
    p % S >= 300 && p % S < 428 && p >= 300 * S && p < 428 * S ? 255 : 0,
  );
  /** The ground with the line `dark` levels darker, and the part. */
  const drawn = (
    on: Ground,
    line: number[],
    shift: number,
    dark: number,
  ): [ReturnType<typeof ground>, Uint8Array] => {
    if (on === 'board') {
      const board = ground((x, y, v) => {
        const c = cover(x, y, line, shift);
        return c ? (v.map((each) => each - dark * c) as typeof v) : v;
      });
      return [board, square];
    }
    const depth = { clean: 0, 'clumps half': 0.5, clumps: 1 }[on];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell =
          (Math.imul((x >> 3) + 1, 73856093) ^
            Math.imul((y >> 3) + 1, 19349663)) >>>
          0;
        const v =
          120 +
          depth * clumps(x, y) +
          fine(x % W, y % H, 0) +
          (cell % 5) -
          2 -
          dark * cover(x, y, line, shift);
        data.set([v, v + 8, v - 10, 255], (y * width + x) * 4);
      }
    }
    return [{ width, height, data }, round];
  };
  /** Each line kind's rates on `on`: lines going on said broken, shifts found, and shifts said to be another kind (each a share), and how far a found shift was read from what it is, on average. */
  const rates = (on: Ground) => {
    const next = random(on.length * 31 + 7);
    return DARK.map((dark) => {
      let broken = 0;
      let other = 0;
      const found = { 3: 0, 5: 0 };
      const off: number[] = [];
      for (let i = 0; i < LINES; i++) {
        const [cx, cy] = on === 'board' ? [364, 364] : [320, 240];
        const reach = on === 'board' ? 24 : 20;
        const line = [
          next() * 180,
          cx + (next() - 0.5) * 2 * reach,
          cy + (next() - 0.5) * 2 * reach,
        ];
        if (lineBreaks(...drawn(on, line, 0, dark)).length) broken++;
        for (const shift of [3, 5] as const) {
          const breaks = lineBreaks(...drawn(on, line, shift, dark));
          const shifted = breaks.find((each) => each.kind === 'shifted');
          if (shifted) {
            found[shift]++;
            off.push(Math.abs((shifted.offset ?? 0) - shift));
          }
          if (breaks.some((each) => each.kind !== 'shifted')) other++;
        }
      }
      const share = (n: number, of = LINES) => Math.round((n / of) * 100);
      return {
        dark,
        broken: share(broken),
        found3: share(found[3]),
        found5: share(found[5]),
        other: share(other, 2 * LINES),
        off:
          Math.round((off.reduce((a, b) => a + b, 0) / off.length) * 100) / 100,
      };
    });
  };

  test.each<Ground>(['clean', 'clumps half', 'clumps', 'board'])(
    'on %s',
    (on) => {
      const got = rates(on);
      console.log(on, JSON.stringify(got));
      const over: string[] = [];
      for (const each of got) {
        const name = `${each.dark} levels darker`;
        if (each.broken > 2)
          over.push(`${name}: going on, ${each.broken}% broken`);
        if (each.other)
          over.push(`${name}: shifted, ${each.other}% another kind`);
        // A known limit, not the bar: 40 levels darker in the board's
        // clumps (±26, grain 5), a 3 px shift is read 2.2–3.4 px with a
        // standard error of 0.5–0.9, about what the eye can tell; held at
        // what is found today.
        const faint = on === 'board' && each.dark === 40;
        const least = on === 'clean' ? 100 : faint ? 55 : 90;
        if (on !== 'clumps' && each.found3 < least) {
          over.push(`${name}: 3 px found ${each.found3}%`);
        }
        if (on === 'clean' && each.found5 < 100) {
          over.push(`${name}: 5 px found ${each.found5}%`);
        }
      }
      expect(over).toEqual([]);
    },
    600_000,
  );
});

describe('what an untouched photo does not give away', () => {
  /** A clear sky above (a soft gradient with the camera's grain), the plate below. */
  const skyOver: Paint = (x, y) => {
    if (y >= H / 2) return plate(x, y);
    const v = 190 + (y / H) * 20;
    return [
      v + noise(x, y, 0),
      v + 6 + noise(x, y, 1),
      v + 18 + noise(x, y, 2),
    ];
  };
  /** The clumps out of focus (a Gaussian of 4 px). */
  const soft = (x: number, y: number) => {
    let sum = 0;
    let weight = 0;
    for (let dy = -12; dy <= 12; dy++) {
      for (let dx = -12; dx <= 12; dx++) {
        const w = Math.exp(-(dx * dx + dy * dy) / 32);
        sum += clumps(x + dx, y + dy) * w;
        weight += w;
      }
    }
    return sum / weight;
  };
  /** The plate with its right half out of focus: the clumps blurred, the grain the sensor adds after the lens still there. */
  const halfSoft: Paint = (x, y) => {
    const v = 120 + (x < W / 2 ? clumps(x, y) : soft(x, y));
    return [
      v + noise(x, y, 0),
      v + 8 + noise(x, y, 1),
      v - 10 + noise(x, y, 2),
    ];
  };
  /** The JPEG board with a blown highlight: a band clipped to white, then saved at quality 90. */
  const blown = jpeg(
    ground((x, y, v) =>
      y >= 330 && y < 420 && x >= 60 && x < 460 ? [255, 255, 255] : v,
    ),
    90,
  );

  test('a clear sky over a textured ground', () => {
    expect(findTells(picture(skyOver)).places).toEqual([]);
  });

  test('a background out of focus, with and without what is where', () => {
    expect(findTells(picture(halfSoft)).places).toEqual([]);
    const kinds = Uint16Array.from({ length: W * H }, (_, p) =>
      p % W < W / 2 ? 1 : 2,
    );
    expect(findTells(picture(halfSoft), { kinds }).places).toEqual([]);
  });

  test('a blown highlight on a JPEG', () => {
    const tells = findTells(blown);
    expect(tells.grid).not.toBeNull();
    expect(tells.places).toEqual([]);
  });

  test('a straight line across a wide part of a big picture', () => {
    const size = 1024;
    const fine = grain(3, 3);
    /** The line at 20.3°, `shift` px lower past x 560 (in the part). */
    const big = (shift: number) => {
      const data = new Uint8ClampedArray(size * size * 4);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const centre = 300 + x * 0.37 + (x > 560 ? shift : 0);
          const v =
            Math.abs(y - centre) < 1.6 ? 40 : 150 + fine(x % W, y % H, 0);
          data.set([v, v, v, 255], (y * size + x) * 4);
        }
      }
      return { width: size, height: size, data };
    };
    const wide = Uint8Array.from({ length: size * size }, (_, p) =>
      ((p % size) - 512) ** 2 + (Math.floor(p / size) - 489) ** 2 < 150 ** 2
        ? 255
        : 0,
    );
    expect(lineBreaks(big(0), wide)).toEqual([]);
    // 4 px down is 3.75 px across it.
    const shifted = lineBreaks(big(4), wide);
    expect(shifted.map((each) => each.kind)).toEqual(['shifted']);
    expect(shifted[0].offset).toBeGreaterThanOrEqual(3.25);
    expect(shifted[0].offset).toBeLessThanOrEqual(4.25);
  });

  test('what is not seen (under half opaque) is left out', () => {
    // The plate with its right half transparent, and its left a clear sky.
    const half: Paint = (x, y) => (x < W / 2 ? [200, 210, 230] : plate(x, y));
    const pixels = picture(half);
    for (let p = 0; p < W * H; p++)
      if (p % W >= W / 2) pixels.data[p * 4 + 3] = 0;
    const kinds = new Uint16Array(W * H).fill(1);
    const tells = findTells(pixels, { kinds });
    expect(tells.places).toEqual([]);
  });
});

describe('what a measure is given', () => {
  const pixels = picture(plate);
  const small = new Uint8Array(10);

  test('something not the picture’s size is a problem, not a number', () => {
    expect(isMeasureProblem(detailOf(pixels, { part: small }))).toBe(true);
    expect(
      isMeasureProblem(detailOf(pixels, { kinds: new Uint16Array(10) })),
    ).toBe(true);
    expect(
      isMeasureProblem(
        detailOf(pixels, {
          before: { width: 10, height: 10, data: new Uint8ClampedArray(400) },
        }),
      ),
    ).toBe(true);
    expect(isMeasureProblem(noiseOf(pixels, small))).toBe(true);
    expect(isMeasureProblem(linesOf(pixels, small))).toBe(true);
    expect(
      isMeasureProblem(tellsOf(pixels, { kinds: new Uint16Array(10) })),
    ).toBe(true);
  });

  test('detail with nothing to compare by kind is not judged, and says so', () => {
    const match = detailMatch(pixels);
    expect(match.fine.weak).toEqual([]);
    expect(match.notJudged).toMatch(/kinds/);
    expect(findTells(pixels).notJudged.detail).toMatch(/kinds/);
  });
});

describe('a picture of 2048 × 2048', () => {
  // How long each measure takes, in Gaussian blurs (σ 2) of the same
  // picture, each the best of three: the machine's speed and load cancel,
  // and what grows faster than the picture (a step over every pair of
  // pixels) would take hundreds. Measured on an M-series Mac under load:
  // a part 600 px across 0.2–0.35 (it reads only round the part, so less
  // the larger the picture), the whole picture's detail 0.8 and its tells
  // 1.5–1.7; the process at most 0.4 GB (the 16 MB picture, its kinds and
  // part, Vitest).
  const BUDGET = { blurs: { part: 1, whole: 3 }, rssMb: 768 };

  test('each measure within its time and memory', () => {
    const size = 2048;
    const fine = grain(5, 9);
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = 120 + clumps(x, y);
        const n = fine(x % W, y % H, 0);
        const i = (y * size + x) * 4;
        data[i] = v + n;
        data[i + 1] = v + 8 + n;
        data[i + 2] = v - 10 + n;
        data[i + 3] = 255;
      }
    }
    const big = { width: size, height: size, data };
    // A part 600 px across.
    const round = Uint8Array.from({ length: size * size }, (_, p) =>
      ((p % size) - 1024) ** 2 + (Math.floor(p / size) - 1024) ** 2 < 300 ** 2
        ? 255
        : 0,
    );
    const kinds = new Uint16Array(size * size).fill(1);
    const best = (run: () => unknown) => {
      let fastest = Number.POSITIVE_INFINITY;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        run();
        fastest = Math.min(fastest, performance.now() - start);
      }
      return fastest;
    };
    const blur = best(() => boxBlur(data.slice(), size, size, 2));
    const blurs = (run: () => unknown) => best(run) / blur;
    const took = {
      part: [
        blurs(() => detailMatch(big, { part: round })),
        blurs(() => noiseMatch(big, round)),
        blurs(() => lineBreaks(big, round)),
      ],
      whole: [
        blurs(() => detailMatch(big, { kinds })),
        blurs(() => findTells(big, { kinds })),
      ],
    };
    const rss =
      (
        globalThis as { process?: { memoryUsage(): { rss: number } } }
      ).process?.memoryUsage().rss ?? 0;
    for (const each of took.part) expect(each).toBeLessThan(BUDGET.blurs.part);
    for (const each of took.whole) {
      expect(each).toBeLessThan(BUDGET.blurs.whole);
    }
    expect(rss / 2 ** 20).toBeLessThan(BUDGET.rssMb);
  }, 120_000);
});

describe('a picture of 24 MP, on a pool of workers', () => {
  // The budget: the whole picture's tells (detail by kind with them)
  // under a second, a part 600 px across under a tenth, each measure;
  // the picture all opaque and with some pixels not.
  // Held on each run's longest path (this thread's time, and each
  // batch's busiest worker, its handing back in it, and its least hand-
  // over): the wall time with a free core for every worker, which the
  // load of the machine, or every package's tests at once, does not
  // lengthen. The best of three, on 4 workers. And loosely on the wall
  // time, twice the budget, when the machine had a core to spare for
  // each worker and the test. On an M-series Mac with 10 cores (load
  // 4–7): the tells ran about 0.6 s wall, a part 60–95 ms.
  const BUDGET = { whole: 1000, part: 100 };

  test('the whole picture within a second, a part within a tenth', async () => {
    const width = 6000;
    const height = 4000;
    const fine = grain(4, 13);
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        // Clumps and grain, and an 8 px grid a level or two deep.
        const cell =
          (Math.imul((x >> 3) + 1, 73856093) ^
            Math.imul((y >> 3) + 1, 19349663)) >>>
          0;
        const v = 120 + clumps(x, y) + fine(x % W, y % H, 0) + (cell % 5) - 2;
        const i = (y * width + x) * 4;
        data[i] = v;
        data[i + 1] = v + 8;
        data[i + 2] = v - 10;
        data[i + 3] = 255;
      }
    }
    // And the same with a pixel in about a hundred under half opaque, all
    // over: the blurs then weigh by what is seen, twice the passes.
    const holed = data.slice();
    for (let p = 0; p < width * height; p++) {
      if (((p % width) * 7 + Math.floor(p / width) * 13) % 97 === 0) {
        holed[p * 4 + 3] = 60;
      }
    }
    const pictures = {
      opaque: { width, height, data },
      holed: { width, height, data: holed },
    };
    const kinds = new Uint16Array(width * height).fill(1);
    const round = new Uint8Array(width * height);
    for (let y = 1700; y < 2300; y++) {
      for (let x = 2700; x < 3300; x++) {
        if ((x - 3000) ** 2 + (y - 2000) ** 2 < 300 ** 2) {
          round[y * width + x] = 255;
        }
      }
    }
    const pool = await startPool(4);
    try {
      const { runner } = pool;
      const runs: Record<string, () => Promise<unknown>> = {};
      for (const [kind, pic] of Object.entries(pictures)) {
        runs[`tells ${kind}`] = () => tellsOn(pic, { kinds }, runner);
        runs[`lines ${kind}`] = () => lineBreaksOn(pic, round, runner);
        runs[`noise ${kind}`] = () => noiseMatchOn(pic, round, runner);
        runs[`detail ${kind}`] = () =>
          detailMatchOn(pic, { part: round }, runner);
      }
      const took: Record<string, string> = {};
      const paths: Record<string, number> = {};
      const walls: Record<string, number> = {};
      for (const [name, run] of Object.entries(runs)) {
        await run();
        let best = Number.POSITIVE_INFINITY;
        let bestWall = Number.POSITIVE_INFINITY;
        for (let i = 0; i < 3; i++) {
          const { wall, path, load, spare } = await pool.time(run);
          best = Math.min(best, path);
          if (spare) bestWall = Math.min(bestWall, wall);
          took[name] =
            `${took[name] ?? ''} ${Math.round(path)}/${Math.round(wall)} ms (load ${load.toFixed(0)})`;
        }
        paths[name] = best;
        if (bestWall < Number.POSITIVE_INFINITY) walls[name] = bestWall;
      }
      // Each measure's longest path / wall, in the message when it fails.
      const over = Object.entries(paths)
        .filter(([name, path]) => {
          const budget = name.startsWith('tells') ? BUDGET.whole : BUDGET.part;
          return path >= budget || (walls[name] ?? 0) >= 2 * budget;
        })
        .map(([name]) => `${name}:${took[name]}`);
      expect(over).toEqual([]);
    } finally {
      await pool.close();
    }
  }, 180_000);

  test('gives what one thread gives, its arrays shared or each worker’s own', async () => {
    // A picture of clumps and grain with an 8 px grid, a dark line through
    // the part shifted where it crosses, a corner under half opaque, and
    // two kinds; the part round, 160 px across.
    const width = 640;
    const height = 480;
    const fine = grain(4, 21);
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const cell =
          (Math.imul((x >> 3) + 1, 73856093) ^
            Math.imul((y >> 3) + 1, 19349663)) >>>
          0;
        let v = 120 + clumps(x, y) + fine(x % W, y % H, 0) + (cell % 5) - 2;
        if (Math.abs(y - 0.4 * x - 110 - (x > 320 ? 4 : 0)) < 2) v -= 70;
        const i = (y * width + x) * 4;
        data.set([v, v + 8, v - 10, x < 120 && y < 90 ? 60 : 255], i);
      }
    }
    const pic = { width, height, data };
    const before = {
      width,
      height,
      data: data.map((v, i) => (i % 4 === 3 ? v : v + ((i * 7) % 5) - 2)),
    };
    const kinds = Uint16Array.from({ length: width * height }, (_, p) =>
      p % width < 300 ? 1 : 2,
    );
    const round = Uint8Array.from({ length: width * height }, (_, p) =>
      ((p % width) - 320) ** 2 + (Math.floor(p / width) - 240) ** 2 < 80 ** 2
        ? 255
        : 0,
    );
    const one = {
      tells: findTells(pic, { kinds }),
      lines: lineBreaks(pic, round),
      noise: noiseMatch(pic, round),
      detail: detailMatch(pic, { part: round, before }),
      byKind: detailMatch(pic, { kinds }),
      changed: detailMatch(pic, { before }),
    };
    expect(one.lines).not.toEqual([]);
    for (const shared of [true, false]) {
      const pool = await startPool(3, { shared });
      try {
        const { runner } = pool;
        expect({
          tells: await tellsOn(pic, { kinds }, runner),
          lines: await lineBreaksOn(pic, round, runner),
          noise: await noiseMatchOn(pic, round, runner),
          detail: await detailMatchOn(pic, { part: round, before }, runner),
          byKind: await detailMatchOn(pic, { kinds }, runner),
          changed: await detailMatchOn(pic, { before }, runner),
        }).toEqual(one);
        const short = { kinds: kinds.subarray(1) };
        expect(isMeasureProblem(tellsOf(pic, short))).toBe(true);
        expect(await tellsOn(pic, short, runner)).toEqual(tellsOf(pic, short));
      } finally {
        await pool.close();
      }
    }
  }, 120_000);

  test('a job that fails, or a worker that stops, fails its batch, and the pool goes on', async () => {
    const pool = await startPool(2, { shared: false });
    try {
      const { runner } = pool;
      await expect(runner.map('nothing', [{}])).rejects.toThrow('no task');
      // Peaks of no votes: reading them throws.
      const job = { near: null, diagonal: 1, least: 0, from: 0, to: 1 };
      await expect(runner.map('peaks', [job])).rejects.toThrow();
      // A long sort (a few tenths of a second), so the worker is still at
      // it when it stops.
      const list = Float32Array.from({ length: 5_000_000 }, random(5));
      const stopped = runner.map('sort', [list, list]);
      await pool.stopWorker(1);
      await expect(stopped).rejects.toThrow('stopped');
      expect(await noiseMatchOn(filled(flatFill), part, runner)).toEqual(
        noiseMatch(filled(flatFill), part),
      );
    } finally {
      await pool.close();
    }
  }, 60_000);

  test('its workers keep spare arrays while a plan runs, and only arrays not shared', async () => {
    for (const shared of [false, true]) {
      const pool = await startPool(2, { shared });
      try {
        // After each batch, the most a worker holds.
        const held: number[] = [];
        const runner: Runner = {
          ...pool.runner,
          map: async (task, jobs) => {
            const done = await pool.runner.map(task, jobs);
            held.push(Math.max(...(await pool.spareBytes())));
            return done;
          },
        };
        await tellsOn(filled(flatFill), {}, runner);
        expect(Math.max(...held) > 0).toBe(!shared);
        expect(await pool.spareBytes()).toEqual([0, 0]);
      } finally {
        await pool.close();
      }
    }
  }, 60_000);

  test('the pool is the cores less one and half the load, 2 to 6', () => {
    expect(poolSize(10)).toBe(6);
    expect(poolSize(10, 7)).toBe(6);
    expect(poolSize(10, 9)).toBe(5);
    expect(poolSize(10, 16)).toBe(2);
    expect(poolSize(4)).toBe(3);
    expect(poolSize(2)).toBe(2);
    expect(poolSize(undefined)).toBe(2);
    expect(poolSize(Number.NaN, Number.NaN)).toBe(2);
    expect(poolSize(10, Number.NaN)).toBe(6);
  });
});

describe('the middle of sorted lists', () => {
  test('a long list sorted by its bits is as sorted by comparing, to the bit', () => {
    let state = 5;
    const random = () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
    for (const length of [4096, 5000, 70_000]) {
      // Ties, both zeros, negatives, tiny and huge values, infinities.
      const list = Float32Array.from({ length }, (_, i) =>
        i % 7 === 0
          ? [0, -0, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY][i % 4]
          : i % 3
            ? Math.round((random() - 0.4) * 12) / 8
            : (random() - 0.5) * 10 ** (random() * 60 - 30),
      );
      const sorted = sortFloats(Float32Array.from(list));
      const compared = list.sort();
      expect(
        new Uint32Array(sorted.buffer).every(
          (bits, i) => bits === new Uint32Array(compared.buffer)[i],
        ),
      ).toBe(true);
    }
  });

  test('is what median gives on them put together, to the bit', () => {
    let state = 11;
    const random = () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
    for (let round = 0; round < 300; round++) {
      const lists = Array.from({ length: 1 + (round % 6) }, () =>
        Float32Array.from(
          { length: Math.floor(random() * (round % 3 ? 40 : 3)) },
          // Few distinct values (ties), negatives, zeros, an outlier.
          () =>
            round % 4
              ? Math.round((random() - 0.4) * 12) / 8
              : (random() - 0.5) * 10 ** (random() * 6),
        ).sort(),
      );
      const all = Float32Array.from(lists.flatMap((list) => [...list]));
      const middle = median(Float32Array.from(all));
      const distances = all.map((v) => Math.abs(v - middle));
      const [m, spread] = sortedMiddle(lists);
      // Equal as numbers (−0 is 0).
      expect(m === middle).toBe(true);
      expect(spread === 1.4826 * median(distances)).toBe(true);
    }
    // Subnormals (under 1.2e-38), both zeros, and both infinities at the
    // ends of lists of four or more (never the middle).
    for (let round = 0; round < 100; round++) {
      const lists = Array.from({ length: 1 + (round % 4) }, () => {
        const list = Float32Array.from(
          { length: 4 + Math.floor(random() * 30) },
          () =>
            round % 2
              ? Math.round((random() - 0.4) * 12) * 1e-40
              : (random() - 0.5) * 10 ** (random() * 4 - 42),
        );
        list[0] = round % 3 ? Number.NEGATIVE_INFINITY : -0;
        list[list.length - 1] = Number.POSITIVE_INFINITY;
        return list.sort();
      });
      const all = Float32Array.from(lists.flatMap((list) => [...list]));
      const middle = median(Float32Array.from(all));
      const distances = all.map((v) => Math.abs(v - middle));
      const [m, spread] = sortedMiddle(lists);
      expect(m === middle).toBe(true);
      expect(spread === 1.4826 * median(distances)).toBe(true);
    }
  });
});
