import { describe, expect, test } from 'vitest';

import { detailMatch } from '../src/check/detail';
import { lineBreaks } from '../src/check/lines';
import { noiseMatch } from '../src/check/noise';
import { qualityOf } from '../src/check/quality';
import { findTells } from '../src/check/tells';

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
});

describe('lines through a part', () => {
  const fine = grain(3, 3);
  /** The part the line goes through: centre (104, 92), radius 22. */
  const inLinePart = (x: number, y: number) =>
    (x - 104) ** 2 + (y - 92) ** 2 < 22 ** 2;
  /** A dark line across the plate, 3 px wide, from (0, 40) falling 0.5 a pixel; `shift` pixels lower past x 126, none past it when `cut`; none in the part when `gone`. */
  const line =
    (options: { gone?: boolean; shift?: number; cut?: boolean } = {}): Paint =>
    (x, y) => {
      const base = 150 + fine(x, y, 0);
      const past = x > 126;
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

  test('one that comes out shifted is said, by how much', () => {
    const breaks = lineBreaks(picture(line({ shift: 5 })), linePart);
    expect(breaks).toHaveLength(1);
    expect(breaks[0].kind).toBe('shifted');
    expect(breaks[0].offset).toBeGreaterThanOrEqual(3);
    expect(breaks[0].offset).toBeLessThanOrEqual(6);
    expect(breaks[0].angle).toBeGreaterThan(20);
    expect(breaks[0].angle).toBeLessThan(33);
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
  /** A JPEG-like grid: each 8 px cell of the plate a little lighter or darker. */
  const cells = (() => {
    const next = random(11);
    return Float32Array.from(
      { length: (W / 8) * (H / 8) },
      () => (next() - 0.5) * 10,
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
