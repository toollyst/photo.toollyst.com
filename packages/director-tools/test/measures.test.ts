import { describe, expect, test } from 'vitest';

import { detailMatch as detailOf } from '../src/check/detail';
import { lineBreaks as linesOf } from '../src/check/lines';
import { noiseMatch as noiseOf } from '../src/check/noise';
import { qualityOf } from '../src/check/quality';
import { isMeasureProblem, type MeasureProblem } from '../src/check/scales';
import { findTells as tellsOf } from '../src/check/tells';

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
});

describe('finding where it was touched, from the picture alone', () => {
  /** A low-quality JPEG's grid: each 8 px cell of the plate up to 12 levels lighter or darker. */
  const cells = (() => {
    const next = random(11);
    return Float32Array.from(
      { length: (W / 8) * (H / 8) },
      () => (next() - 0.5) * 24,
    );
  })();
  const gridded: Paint = (x, y) => {
    const step = cells[Math.floor(y / 8) * (W / 8) + Math.floor(x / 8)];
    const [r, g, b] = plate(x, y);
    return [r + step, g + step, b + step];
  };

  test('the photo as it was shows nothing', () => {
    const tells = findTells(picture(gridded));
    expect(tells.grid).not.toBeNull();
    expect(tells.places).toEqual([]);
  });

  test('a part without the camera’s grain is found by its noise, where it is', () => {
    const tells = findTells(
      picture((x, y) => (inPart(x, y) ? cleanFill(x, y) : gridded(x, y))),
    );
    expect(tells.places.length).toBeGreaterThan(0);
    const [first] = tells.places;
    expect(first.by).toContain('noise');
    expect(first.area.x).toBeGreaterThanOrEqual(0.15);
    expect(first.area.x + first.area.width).toBeLessThanOrEqual(0.85);
  });

  test('a part pasted without the grid every other part carries is found by it', () => {
    const tells = findTells(
      picture((x, y) => (inPart(x, y) ? plate(x, y) : gridded(x, y))),
    );
    expect(tells.places.some((place) => place.by.includes('grid'))).toBe(true);
  });

  test('a picture with no grid says none', () => {
    expect(findTells(picture(plate)).grid).toBeNull();
  });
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
  const cells = (() => {
    const next = random(11);
    return Float32Array.from(
      { length: (W / 8) * (H / 8) },
      () => (next() - 0.5) * 24,
    );
  })();
  /** The JPEG-like plate with a blown highlight: a band clipped to white. */
  const blown: Paint = (x, y) => {
    if (y >= 64 && y < 128 && x >= 32 && x < 160) return [255, 255, 255];
    const step = cells[Math.floor(y / 8) * (W / 8) + Math.floor(x / 8)];
    const [r, g, b] = plate(x, y);
    return [r + step, g + step, b + step];
  };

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
    const tells = findTells(picture(blown));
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

describe('a crop of the original at 4096 × 4096', () => {
  // Measured alone on an M-series Mac: detail 4.9 s, noise 2.9 s, lines
  // 4.7 s, tells 6.6 s, the process at most 0.8 GB (the 64 MB picture, its
  // kinds and part, Vitest). Beside the other test files they take about
  // three times as long. The budget is for what grows faster than the
  // picture (a step over every pair of pixels would take hours here).
  const BUDGET = { seconds: 60, rssMb: 3072 };

  test('each measure within its time and memory', () => {
    const size = 4096;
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
    const round = Uint8Array.from({ length: size * size }, (_, p) =>
      ((p % size) - 2048) ** 2 + (Math.floor(p / size) - 2048) ** 2 < 600 ** 2
        ? 255
        : 0,
    );
    const kinds = new Uint16Array(size * size).fill(1);
    const memory = () =>
      (
        globalThis as { process?: { memoryUsage(): { rss: number } } }
      ).process?.memoryUsage().rss ?? 0;
    const took: Record<string, { seconds: number; rssMb: number }> = {};
    for (const [name, run] of [
      ['detail', () => detailMatch(big, { part: round })],
      ['noise', () => noiseMatch(big, round)],
      ['lines', () => lineBreaks(big, round)],
      ['tells', () => findTells(big, { kinds })],
    ] as const) {
      const start = performance.now();
      run();
      took[name] = {
        seconds: Math.round(performance.now() - start) / 1000,
        rssMb: Math.round(memory() / 2 ** 20),
      };
    }
    for (const { seconds, rssMb } of Object.values(took)) {
      expect(seconds).toBeLessThan(BUDGET.seconds);
      expect(rssMb).toBeLessThan(BUDGET.rssMb);
    }
  }, 300_000);
});
