import { describe, expect, it } from 'vitest';

import type { PathData } from '../../src/core/path/vector-path';
import {
  speckOf,
  TRACE_PRESETS,
  TRACE_SIDE,
  type TraceSettings,
  traceScale,
} from '../../src/trace/settings';
import {
  type SeenPicture,
  type TracedPicture,
  traceOf,
} from '../../src/trace/trace';
import { picture, type Rgba } from './picture';

const trace = (
  width: number,
  height: number,
  at: (x: number, y: number) => Rgba,
  settings: TraceSettings,
  noise = 0,
) =>
  traceOf({ width, height, data: picture(width, height, at, noise) }, settings);

/** How much of a pixel is in a shape: 8 × 8 places in it. */
const covered = (inside: (x: number, y: number) => boolean) => {
  return (x: number, y: number) => {
    let count = 0;
    for (let i = 0; i < 64; i++) {
      if (inside(x + ((i % 8) + 0.5) / 8, y + (Math.floor(i / 8) + 0.5) / 8)) {
        count++;
      }
    }
    return count / 64;
  };
};

/** One color over another, as much as `share`. */
const over = (
  top: readonly number[],
  under: readonly number[],
  share: number,
): Rgba => [
  Math.round(under[0] + (top[0] - under[0]) * share),
  Math.round(under[1] + (top[1] - under[1]) * share),
  Math.round(under[2] + (top[2] - under[2]) * share),
  255,
];

/** A path's subpaths as polygons (curves in sixteen steps). */
function polygons(path: PathData) {
  return path.map(({ points }) => {
    const out: [number, number][] = [];
    points.forEach((to, i) => {
      const from = points[(i + points.length - 1) % points.length];
      const c1 = from.out ?? from;
      const c2 = to.in ?? to;
      for (let step = 1; step <= 16; step++) {
        const t = step / 16;
        const u = 1 - t;
        const [a, b, c, d] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
        out.push([
          a * from.x + b * c1.x + c * c2.x + d * to.x,
          a * from.y + b * c1.y + c * c2.y + d * to.y,
        ]);
      }
    });
    return out;
  });
}

/** Whether `[x, y]` is inside the polygons, even-odd. */
function inside(shapes: [number, number][][], x: number, y: number) {
  let isIn = false;
  for (const shape of shapes) {
    shape.forEach(([x1, y1], i) => {
      const [x2, y2] = shape[(i + 1) % shape.length];
      if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) {
        isIn = !isIn;
      }
    });
  }
  return isIn;
}

/** What a trace shows at a place: its topmost shape's color, or null. */
function shower({ shapes }: TracedPicture) {
  const drawn = shapes
    .map(({ color, path }) => ({ color, outline: polygons(path) }))
    .reverse();
  return (x: number, y: number) =>
    drawn.find(({ outline }) => inside(outline, x, y))?.color ?? null;
}

const rgbOf = (hex: string | null) =>
  [1, 3, 5].map((at) => Number.parseInt((hex ?? '#').slice(at, at + 2), 16));
const distance = (hex: string | null, rgb: readonly number[]) =>
  hex ? Math.hypot(...rgbOf(hex).map((v, i) => v - rgb[i])) : Infinity;

const WHITE = [255, 255, 255] as const;
const INK = [20, 40, 160] as const;

describe('a logo', () => {
  const disc = covered((x, y) => Math.hypot(x - 60, y - 50) < 32.3);

  it('has a round thing round, in a few points, closer than a pixel', () => {
    const traced = trace(120, 100, (x, y) => over(INK, WHITE, disc(x, y)), {
      preset: 'logo',
    });
    expect(traced.shapes.map(({ color }) => color)).toEqual([
      '#ffffff',
      '#1428a0',
    ]);
    // The white goes on under the disc, whole.
    expect(traced.shapes[0].path).toHaveLength(1);
    const [round] = traced.shapes[1].path;
    expect(round.points.length).toBeLessThanOrEqual(8);
    expect(round.points.every((point) => point.in && point.out)).toBe(true);
    for (const [x, y] of polygons([round])[0]) {
      expect(Math.abs(Math.hypot(x - 60, y - 50) - 32.3)).toBeLessThan(0.3);
    }
  });

  it('has it as round in a picture a JPEG or a camera has left unrest in', () => {
    const { shapes } = trace(
      120,
      100,
      (x, y) => over(INK, WHITE, disc(x, y)),
      { preset: 'logo' },
      14,
    );
    expect(shapes).toHaveLength(2);
    expect(shapes[1].path).toHaveLength(1);
    expect(shapes[1].path[0].points).toHaveLength(4);
    for (const [x, y] of polygons(shapes[1].path)[0]) {
      expect(Math.abs(Math.hypot(x - 60, y - 50) - 32.3)).toBeLessThan(0.5);
    }
  });

  it('has a part of a circle between two corners as one', () => {
    const half = covered((x, y) => x > 60 && Math.hypot(x - 60, y - 50) < 32);
    const { shapes } = trace(120, 100, (x, y) => over(INK, WHITE, half(x, y)), {
      preset: 'logo',
    });
    const [{ points }] = shapes[1].path;
    expect(points.length).toBeLessThanOrEqual(4);
    for (const [x, y] of polygons(shapes[1].path)[0]) {
      const off =
        x < 60.5 ? Math.abs(x - 60) : Math.abs(Math.hypot(x - 60, y - 50) - 32);
      expect(off).toBeLessThan(0.6);
    }
  });

  it('leaves what is nearly round, but no circle, as it is', () => {
    // A square with its corners rounded far.
    const inside = covered(
      (x, y) => ((x - 60) / 32) ** 4 + ((y - 50) / 32) ** 4 < 1,
    );
    const { shapes } = trace(
      120,
      100,
      (x, y) => over(INK, WHITE, inside(x, y)),
      { preset: 'logo' },
    );
    for (const [x, y] of polygons(shapes[1].path)[0]) {
      const r = (((x - 60) / 32) ** 4 + ((y - 50) / 32) ** 4) ** 0.25;
      expect(Math.abs(r - 1) * 32).toBeLessThan(0.5);
    }
  });

  it('has a square square: four corners, no handles, where they are', () => {
    const square = covered(
      (x, y) => x > 20.5 && x < 80.5 && y > 15 && y < 70.25,
    );
    const { shapes } = trace(
      110,
      90,
      (x, y) => over(INK, WHITE, square(x, y)),
      { preset: 'logo' },
    );
    const { points } = shapes[1].path[0];
    expect(points).toHaveLength(4);
    for (const [x, y] of [
      [20.5, 15],
      [80.5, 15],
      [80.5, 70.25],
      [20.5, 70.25],
    ]) {
      const off = Math.min(
        ...points.map((point) => Math.hypot(point.x - x, point.y - y)),
      );
      expect(off).toBeLessThan(0.35);
    }
    expect(points.every((point) => !point.in && !point.out)).toBe(true);
  });

  /** Two halves of color with a third across them both. */
  const three = (x: number, y: number): Rgba =>
    Math.abs(y - 40 - 10 * Math.sin(x / 15)) < 8
      ? [30, 150, 60, 255]
      : x < 60
        ? [230, 120, 40, 255]
        : [20, 40, 220, 255];

  it('leaves no gap where colors touch', () => {
    const at = shower(trace(120, 80, three, { preset: 'logo' }));
    for (let y = 0.25; y < 80; y += 0.5) {
      for (let x = 0.25; x < 120; x += 0.5) {
        expect(at(x, y), `${x}, ${y}`).not.toBeNull();
      }
    }
  });

  it('is not unsettled by grain, nor grows colors of it', () => {
    const { shapes } = trace(120, 80, three, { preset: 'logo' }, 10);
    expect(shapes).toHaveLength(3);
    const points = shapes.flatMap(({ path }) => path.flatMap((s) => s.points));
    expect(points.length).toBeLessThan(60);
  });

  it('has as many colors as it has, and no more than asked for', () => {
    const colors = (n: number, most?: number) =>
      trace(
        n * 12,
        40,
        (x) => {
          const k = Math.floor(x / 12);
          return [(k * 97) % 256, (k * 53 + 40) % 256, (k * 151) % 256, 255];
        },
        { preset: 'logo', ...(most ? { colors: most } : {}) },
      ).shapes.length;
    expect(colors(9)).toBe(9);
    expect(colors(9, 4)).toBe(4);
  });

  it('keeps a shade its own color, not the dark of a small eye in it', () => {
    const FUR = [205, 115, 45] as const;
    const SHADE = [130, 66, 22] as const;
    const EYE = [32, 22, 16] as const;
    const at = shower(
      trace(
        240,
        160,
        (x, y) => {
          const r = Math.hypot(x - 160, y - 80);
          const [red, green, blue] =
            r < 14 ? EYE : r < 50 ? SHADE : x < 50 ? [235, 230, 220] : FUR;
          return [red, green, blue, 255];
        },
        { preset: 'logo', colors: 4 },
        16,
      ),
    );
    expect(distance(at(160, 115), SHADE)).toBeLessThan(30);
    expect(distance(at(160, 80), EYE)).toBeLessThan(30);
    expect(distance(at(90, 20), FUR)).toBeLessThan(30);
  });
});

describe('a sketch', () => {
  it('is its ink alone, whatever the light on the paper', () => {
    const line = covered(
      (x, y) => Math.abs(y - 60 - 25 * Math.sin(x / 25)) < 1.6,
    );
    const traced = trace(
      200,
      120,
      (x, y) => {
        // Lit from the left: the paper's right is as dark as pale ink.
        const paper = 245 - x * 0.7;
        const light = [paper, paper, paper - 8];
        return over(
          light.map((v) => v * 0.3),
          light,
          line(x, y),
        );
      },
      { preset: 'sketch' },
      4,
    );
    expect(traced.shapes).toHaveLength(1);
    const at = shower(traced);
    let wrong = 0;
    for (let y = 0; y < 120; y++) {
      for (let x = 0; x < 200; x++) {
        const share = line(x, y);
        if (share > 0.05 && share < 0.95) continue;
        if ((at(x + 0.5, y + 0.5) !== null) !== share > 0.5) wrong++;
      }
    }
    expect(wrong).toBeLessThan(24);
  });
});

describe('a photo', () => {
  /** A sky growing paler, and a hill. */
  const land = (x: number, y: number): Rgba =>
    y > 70 + 12 * Math.sin(x / 30)
      ? [60 + x / 8, 90, 40, 255]
      : [90 + y, 140 + y / 2, 220, 255];

  it('is that many flat colors, none of it missing', () => {
    const traced = trace(200, 120, land, { preset: 'photo', colors: 6 }, 5);
    expect(traced.shapes.length).toBeLessThanOrEqual(6);
    expect(traced.shapes.length).toBeGreaterThan(3);
    const at = shower(traced);
    for (let y = 0.5; y < 120; y += 3) {
      for (let x = 0.5; x < 200; x += 3) {
        const color = at(x, y);
        expect(color, `${x}, ${y}`).not.toBeNull();
        expect(
          distance(color, land(Math.floor(x), Math.floor(y))),
        ).toBeLessThan(Math.abs(y - 70 - 12 * Math.sin(x / 30)) < 2 ? 400 : 60);
      }
    }
  });
});

describe('a picture nobody says what it is', () => {
  const as = (at: (x: number, y: number) => Rgba, noise = 0) =>
    trace(240, 160, at, {}, noise).preset;

  it('is a logo when it is flat', () => {
    const disc = covered((x, y) => Math.hypot(x - 60, y - 50) < 32);
    expect(as((x, y) => over(INK, WHITE, disc(x, y)))).toBe('logo');
  });

  it('is a sketch when it is ink on paper', () => {
    const line = covered(
      (x, y) => Math.abs(y - 60 - 25 * Math.sin(x / 25)) < 2,
    );
    expect(as((x, y) => over(INK, [225, 220, 210], line(x, y)), 6)).toBe(
      'sketch',
    );
  });

  it('is a photo else, in color or gray', () => {
    expect(as((x, y) => [x, 90 + y / 2, 200 - x / 2, 255], 6)).toBe('photo');
    expect(
      as((x, y) => {
        const v = 128 + 100 * Math.sin(x / 9) * Math.sin(y / 9);
        return [v, v, v, 255];
      }, 6),
    ).toBe('photo');
  });
});

describe('any of them', () => {
  /** An orange disc and a black bar on clear. */
  const cutOut = (x: number, y: number): Rgba =>
    Math.hypot(x - 40, y - 40) < 25
      ? [230, 120, 40, 255]
      : x > 80 && x < 110 && y > 20 && y < 60
        ? [20, 20, 20, 255]
        : [0, 0, 0, 0];

  it.each(TRACE_PRESETS)('leaves the clear out with %s', (preset) => {
    const at = shower(trace(120, 80, cutOut, { preset, colors: 4 }));
    expect(at(5, 5)).toBeNull();
    expect(at(70, 70)).toBeNull();
    expect(at(95, 40)).not.toBeNull();
  });

  it.each(TRACE_PRESETS)(
    'adds nothing for a clear picture with %s',
    (preset) => {
      expect(trace(20, 10, () => [0, 0, 0, 0], { preset }).shapes).toEqual([]);
    },
  );

  it('traces a mostly covered pixel as the color it shows, and leaves a mostly clear one out', () => {
    const at = shower(
      trace(
        120,
        80,
        (x, y) =>
          x < 60
            ? [230, 120, 40, 190]
            : y < 40
              ? [20, 40, 220, 60]
              : [20, 40, 220, 255],
        { preset: 'logo', colors: 4 },
      ),
    );
    expect(distance(at(30, 40), [230, 120, 40])).toBeLessThan(8);
    expect(at(90, 15)).toBeNull();
    expect(distance(at(90, 65), [20, 40, 220])).toBeLessThan(8);
  });

  it('leaves out dots narrower than asked', () => {
    const dots = (x: number, y: number): Rgba =>
      over(
        INK,
        WHITE,
        Math.max(
          covered((a, b) => Math.hypot(a - 30, b - 30) < 3)(x, y),
          covered((a, b) => Math.hypot(a - 70, b - 30) < 12)(x, y),
        ),
      );
    const dotsLeft = (speck: number) =>
      trace(100, 60, dots, { preset: 'logo', speck }).shapes[1].path.length;
    expect(dotsLeft(2)).toBe(2);
    expect(dotsLeft(8)).toBe(1);
  });

  it('follows the picture more closely the more detail is asked for', () => {
    const wavy = covered(
      (x, y) => y > 50 + 6 * Math.sin(x / 5) + 3 * Math.sin(x / 2.3),
    );
    const points = (detail: number) =>
      trace(200, 100, (x, y) => over(INK, WHITE, wavy(x, y)), {
        preset: 'logo',
        detail,
      }).shapes[1].path.reduce((sum, { points: all }) => sum + all.length, 0);
    const [least, usual, most] = [0, 50, 100].map(points);
    expect(least).toBeLessThan(usual);
    expect(usual).toBeLessThanOrEqual(most);
  });

  it('gives a large picture in its own pixels, looked at smaller', () => {
    const [width, height] = [3000, 300];
    expect(traceScale('logo', width, height)).toBeCloseTo(
      TRACE_SIDE.logo / width,
    );
    expect(traceScale('logo', width, height, 100)).toBe(1);
    const traced = trace(
      width,
      height,
      (x, y) => over(INK, WHITE, x > 1500 && y > 100 && y < 200 ? 1 : 0),
      { preset: 'logo' },
    );
    expect([traced.width, traced.height]).toEqual([width, height]);
    const { points } = traced.shapes[1].path[0];
    const xs = points.map((point) => point.x);
    expect(Math.min(...xs)).toBeCloseTo(1500, -0.5);
    expect(Math.max(...xs)).toBeCloseTo(3000, -0.5);
  });

  it('looks once at a picture traced again with other settings, and gives the same', () => {
    const at = (x: number, y: number) =>
      over(INK, WHITE, Math.hypot(x - 50, y - 40) < 20 ? 1 : 0);
    const data = picture(100, 80, at);
    const said: string[] = [];
    let last: SeenPicture | null = null;
    const again = (settings: TraceSettings, of = data) =>
      traceOf({ width: 100, height: 80, data: of }, settings, {
        status: (message) => said.push(message),
        last,
        keep: (seen) => {
          last = seen;
        },
      });
    again({ preset: 'logo' });
    const finer = again({ preset: 'logo', detail: 80 }, data.slice());
    expect(said.filter((message) => message.includes('colors'))).toHaveLength(
      1,
    );
    expect(finer).toEqual(trace(100, 80, at, { preset: 'logo', detail: 80 }));
    // Another picture, or other colors: looked at anew.
    again({ preset: 'logo', colors: 2 });
    again(
      { preset: 'logo', colors: 2 },
      picture(100, 80, () => [9, 9, 9, 255]),
    );
    expect(said.filter((message) => message.includes('colors'))).toHaveLength(
      3,
    );
  });

  it('refuses a picture that is not as large as it says', () => {
    expect(() =>
      traceOf(
        { width: 10, height: 10, data: new Uint8Array(40) },
        { preset: 'logo' },
      ),
    ).toThrow('not as large');
  });

  it('leaves larger dots out of a larger photo', () => {
    expect(speckOf('photo', 400, 300)).toBe(3);
    expect(speckOf('photo', 6000, 4000)).toBeGreaterThan(20);
  });
});
