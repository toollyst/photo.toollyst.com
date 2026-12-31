import { describe, expect, test } from 'vitest';

import {
  type FreeformPoint,
  freeformAt,
  freeformField,
  freeformIsSlow,
  freeformSources,
  normalizeFreeformPoints,
} from '../../../src/core/paint/freeform-gradient';
import { fillOf } from '../../../src/core/paint/paint-geometry';

const at = (data: Uint8ClampedArray, width: number, x: number, y: number) => [
  ...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4),
];

describe('freeform gradients', () => {
  test('each point its own color where it sits, the colors meeting between', () => {
    const data = freeformField(
      [
        { x: 0, y: 0.5, color: '#ff0000', spread: 50 },
        { x: 1, y: 0.5, color: '#0000ff', spread: 50 },
      ],
      100,
      10,
    );
    const left = at(data, 100, 0, 5);
    const middle = at(data, 100, 50, 5);
    const right = at(data, 100, 99, 5);
    expect(left[0]).toBeGreaterThan(240);
    expect(right[2]).toBeGreaterThan(240);
    // Halfway: half each.
    expect(Math.abs(middle[0] - middle[2])).toBeLessThan(16);
    expect(middle[3]).toBe(255);
  });

  test('a wider spread reaches further; a clear point fades, not darkens', () => {
    const red = (spread: number) =>
      at(
        freeformField(
          [
            { x: 0, y: 0.5, color: '#ff0000', spread },
            { x: 1, y: 0.5, color: '#0000ff', spread: 20 },
          ],
          100,
          10,
        ),
        100,
        60,
        5,
      )[0];
    expect(red(90)).toBeGreaterThan(red(20) + 40);
    const faded = at(
      freeformField(
        [
          { x: 0, y: 0, color: '#ffffff', spread: 50 },
          { x: 1, y: 1, color: '#ffffff00', spread: 50 },
        ],
        20,
        20,
      ),
      20,
      10,
      10,
    );
    expect(faded.slice(0, 3)).toEqual([255, 255, 255]);
    expect(faded[3]).toBeLessThan(200);
  });

  test('kept points, and a fill with none yet', () => {
    expect(
      normalizeFreeformPoints([
        { x: 2, y: -1, color: '#00ff00' },
        { x: 0.5, color: '#000000' },
        'no',
      ]),
    ).toEqual([{ x: 1, y: 0, color: '#00ff00', spread: 50 }]);
    expect(
      fillOf(
        {
          fillStyle: 'freeform',
          fill: '#ff0000',
          fillEnd: '#0000ff',
          fillAngle: 0,
        },
        40,
        20,
      ),
    ).toMatchObject({
      type: 'freeform',
      width: 40,
      height: 20,
      points: [{ color: '#ff0000' }, { color: '#0000ff' }],
    });
  });
});

/** The field as it is defined, pixel by pixel: what the fast one must equal. */
function reference(
  points: readonly FreeformPoint[],
  width: number,
  height: number,
): number[] {
  const diagonal = Math.hypot(width, height);
  const each = points.map((point) => {
    const hex = (i: number) => Number.parseInt(point.color.slice(i, i + 2), 16);
    const alpha = (point.color.length === 9 ? hex(7) : 255) / 255;
    return {
      x: point.x * width,
      y: point.y * height,
      c: [hex(1) * alpha, hex(3) * alpha, hex(5) * alpha, alpha],
      reach: diagonal * (0.05 + (0.95 * point.spread) / 100),
      line: point.line,
    };
  });
  type Source = (typeof each)[number];
  const lines = new Map<number, Source[]>();
  const lone: Source[] = [];
  for (const point of each) {
    if (point.line === undefined) lone.push(point);
    else lines.set(point.line, [...(lines.get(point.line) ?? []), point]);
  }
  const segments: [Source, Source][] = [];
  for (const line of lines.values()) {
    if (line.length === 1) lone.push(line[0]);
    for (let i = 0; i + 1 < line.length; i++)
      segments.push([line[i], line[i + 1]]);
  }
  const out: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0, 0];
      let weights = 0;
      const add = (d2: number, reach: number, c: number[]) => {
        const n = d2 / (reach * reach);
        const w = 1 / (n * n + 1e-9);
        weights += w;
        for (let k = 0; k < 4; k++) sum[k] += c[k] * w;
      };
      const [px, py] = [x + 0.5, y + 0.5];
      for (const p of lone)
        add((px - p.x) ** 2 + (py - p.y) ** 2, p.reach, p.c);
      for (const [p, q] of segments) {
        const [dx, dy] = [q.x - p.x, q.y - p.y];
        const l2 = dx * dx + dy * dy;
        const t =
          l2 > 0
            ? Math.min(1, Math.max(0, ((px - p.x) * dx + (py - p.y) * dy) / l2))
            : 0;
        add(
          (px - p.x - t * dx) ** 2 + (py - p.y - t * dy) ** 2,
          p.reach * (1 - t) + q.reach * t,
          p.c.map((v, k) => v * (1 - t) + q.c[k] * t),
        );
      }
      const alpha = sum[3] / weights;
      out.push(
        ...(alpha > 0
          ? sum.slice(0, 3).map((v) => v / weights / alpha)
          : [0, 0, 0]),
        alpha * 255,
      );
    }
  }
  return out;
}

describe('freeform gradients with many points', () => {
  // Seeded, so the test reads the same every time.
  const random = (() => {
    let seed = 7;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  })();
  const color = () =>
    `#${Array.from({ length: 4 }, () =>
      Math.floor(random() * 256)
        .toString(16)
        .padStart(2, '0'),
    ).join('')}`;
  const many = Array.from({ length: 300 }, (_, i) => ({
    x: random(),
    y: random(),
    color: color(),
    spread: random() * 100,
    ...(i % 3 ? {} : { line: i % 7 }),
  }));

  test('keeps every point: no most', () => {
    expect(normalizeFreeformPoints(many)).toHaveLength(300);
  });

  test('is the field as defined, to the byte', () => {
    const points = normalizeFreeformPoints(many);
    const fast = freeformField(points, 37, 23);
    const slow = reference(points, 37, 23);
    let off = 0;
    for (let i = 0; i < slow.length; i++) {
      off = Math.max(
        off,
        Math.abs(fast[i] - Math.min(255, Math.max(0, slow[i]))),
      );
    }
    // Rounding to a byte may fall either side of a half.
    expect(off).toBeLessThanOrEqual(1);
  });

  test('says when it is slow to work out', () => {
    expect(freeformIsSlow(many.slice(0, 32))).toBe(false);
    expect(freeformIsSlow(Array.from({ length: 5000 }, () => many[0]))).toBe(
      true,
    );
    // On the GPU, at every pixel: by how many it covers.
    const megapixels = (count: number) => count * 1e6;
    expect(freeformIsSlow(many, megapixels(24))).toBe(false);
    const lots = Array.from({ length: 2000 }, () => many[0]);
    expect(freeformIsSlow(lots, megapixels(1))).toBe(false);
    expect(freeformIsSlow(lots, megapixels(24))).toBe(true);
  });
});

describe('freeform gradients in Lines mode', () => {
  test('points on a line color all along it, each segment one color to the next', () => {
    const line = (y: number) => [
      { x: 0, y, color: '#ff0000', spread: 10, line: 0 },
      { x: 1, y, color: '#0000ff', spread: 10, line: 0 },
    ];
    const lined = freeformField(
      [...line(0.1), { x: 0.5, y: 0.4, color: '#00ff00', spread: 10 }],
      100,
      100,
    );
    // Along the line, the colors between its ends.
    const quarter = at(lined, 100, 25, 10);
    expect(quarter[0]).toBeGreaterThan(150);
    expect(quarter[2]).toBeGreaterThan(30);
    expect(quarter[1]).toBeLessThan(40);
    // As points alone, the middle of that line is nearer the green point
    // than either end: green; on a line, the line's.
    const alone = freeformField(
      [
        ...line(0.1).map(({ line: _line, ...point }) => point),
        { x: 0.5, y: 0.4, color: '#00ff00', spread: 10 },
      ],
      100,
      100,
    );
    expect(at(alone, 100, 50, 10)[1]).toBeGreaterThan(
      at(lined, 100, 50, 10)[1] + 40,
    );
  });

  test('keeps a line number that reads', () => {
    expect(
      normalizeFreeformPoints([
        { x: 0, y: 0, color: '#000000', spread: 50, line: 2 },
        { x: 0, y: 0, color: '#000000', spread: 50, line: 1.5 },
        { x: 0, y: 0, color: '#000000', spread: 50, line: null },
      ]).map((point) => point.line),
    ).toEqual([2, undefined, undefined]);
  });
});

describe('freeform gradients worked out at any place, in floats', () => {
  const random = (() => {
    let seed = 11;
    return () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  })();
  const color = () =>
    `#${Array.from({ length: 4 }, () =>
      Math.floor(random() * 256)
        .toString(16)
        .padStart(2, '0'),
    ).join('')}`;
  const many = normalizeFreeformPoints(
    Array.from({ length: 120 }, (_, i) => ({
      x: random(),
      y: random(),
      color: color(),
      spread: random() * 100,
      ...(i % 4 ? {} : { line: i % 5 }),
    })),
  );

  test('is the field as defined at each pixel middle, unrounded', () => {
    const sources = freeformSources(many, 29, 17);
    const slow = reference(many, 29, 17);
    let off = 0;
    for (let y = 0; y < 17; y++) {
      for (let x = 0; x < 29; x++) {
        const got = freeformAt(sources, x + 0.5, y + 0.5);
        const i = (y * 29 + x) * 4;
        for (let k = 0; k < 4; k++) {
          off = Math.max(off, Math.abs(got[k] * 255 - slow[i + k]));
        }
      }
    }
    expect(off).toBeLessThan(1e-9);
  });

  test('is the same field whatever size the box is worked out at', () => {
    const small = freeformSources(many, 40, 30);
    const big = freeformSources(many, 4000, 3000);
    for (const [u, v] of [
      [3.25, 7.5],
      [20, 15],
      [39.9, 0.1],
    ]) {
      const a = freeformAt(small, u, v);
      const b = freeformAt(big, u * 100, v * 100);
      for (let k = 0; k < 4; k++) expect(b[k]).toBeCloseTo(a[k], 9);
    }
  });

  test('keeps what lies between points closer than a 256 grid holds', () => {
    // Two points 2 px apart in a 2000 px box: the 8-bit engine's grid (256
    // on the long side) puts both in one cell; worked out where each pixel
    // is, each is its own color where it sits.
    const sources = freeformSources(
      [
        { x: 0.5, y: 0.5, color: '#ff0000', spread: 0 },
        { x: 0.501, y: 0.5, color: '#0000ff', spread: 0 },
      ],
      2000,
      1000,
    );
    expect(freeformAt(sources, 1000, 500)[0]).toBeGreaterThan(0.99);
    expect(freeformAt(sources, 1002, 500)[2]).toBeGreaterThan(0.99);
    const between = freeformAt(sources, 1001, 500);
    expect(between[0]).toBeCloseTo(0.5, 6);
    expect(between[2]).toBeCloseTo(0.5, 6);
  });

  test('a see-through point fades, its color kept straight; none is clear', () => {
    const sources = freeformSources(
      [
        { x: 0, y: 0, color: '#ff8000', spread: 50 },
        { x: 1, y: 1, color: '#ff800000', spread: 50 },
      ],
      10,
      10,
    );
    const middle = freeformAt(sources, 5, 5);
    expect(middle[0]).toBeCloseTo(1, 9);
    expect(middle[1]).toBeCloseTo(128 / 255, 9);
    expect(middle[3]).toBeCloseTo(0.5, 9);
    expect(freeformAt(freeformSources([], 10, 10), 5, 5)).toEqual([0, 0, 0, 0]);
  });
});
