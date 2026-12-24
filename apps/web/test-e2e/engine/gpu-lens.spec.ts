import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { start } from './agent';
import { gate, gpuTimeout, startWithModels } from './gpu-gates';

/*
 * The Lens, Lens by depth and Path blurs (`layers/blur`) give what their
 * pure functions give worked out on the CPU (`lensBlur`, `depthBlurMask`,
 * `pathBlur`), within 1/4096 (as much of a value past 1): every iris and
 * bokeh, light far past white, see-through pixels, the ends of their
 * ranges, previews, and pictures a pixel wide or as wide as the GPU takes.
 * The render worker works both out (`bench-lens.ts`).
 *
 * They are timed only when asked: `LENS_TIMES` the names of the rows, `;`
 * between (`all` for every one), into the file `LENS_TIMES_OUT` names.
 */

type Given = Record<string, unknown>;
type Case = {
  given: Given;
  width?: number;
  height?: number;
  scale?: number;
  spots?: number;
  sky?: boolean;
  reach?: number;
};
type Apart = {
  worst: number;
  past: number;
  floats: number;
  at: { x: number; y: number; channel: number; got: number; want: number };
  finite: boolean;
  steps: number;
};

/** An ordinary picture's size: both sides end inside a workgroup, a grid's cell and a shrunk block. */
const SIZE = { width: 421, height: 300 };

/** A radius in pixels as the layer takes it: a share of the shorter side. */
const px = (radius: number, short = SIZE.height) => (radius / short) * 100;

const lens = (given: Given, more: Omit<Case, 'given'> = {}): Case => ({
  given: { method: 'lens', ...given },
  ...more,
});

/** Holds each case to the CPU's floats; the farthest of each, told. */
async function hold(page: Page, cases: Case[]) {
  const told: string[] = [];
  for (const each of cases) {
    const name = JSON.stringify(each).slice(0, 300);
    const apart = await gate<Apart>(page, 'lens-check', { ...SIZE, ...each });
    const { worst, past, at, finite, steps } = apart;
    expect.soft(finite, name).toBe(true);
    // No pixel where a float's rounding picks a side of a step.
    expect.soft(steps, name).toBe(0);
    expect
      .soft({ past }, `${name}: ${JSON.stringify(at)}`)
      .toEqual({ past: 0 });
    told.push(`${worst.toFixed(3)} ${name}`);
  }
  console.log(`of the limit:\n${told.join('\n')}`);
}

const BLADES = ['0', '3', '6', '8'];
const BOKEHS = ['plain', 'bubble', 'ring', 'cat-eye'];

test('a lens blur is its iris round each pixel: every shape', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  await hold(
    page,
    BLADES.flatMap((blades, k) =>
      BOKEHS.map((bokeh, j) =>
        lens(
          {
            blades,
            bokeh,
            radius: px(5 + k + j / 2),
            curvature: 25 * k,
            rotation: 17 * j,
          },
          { spots: 2.5 },
        ),
      ),
    ),
  );
});

test('a lens blur from under a pixel to as wide as the picture', async ({
  page,
}) => {
  gpuTimeout(180_000);
  await start(page);
  // The largest worked out at full size, and just past it on a copy half
  // as large; then ever smaller copies.
  const radii = [0.4, 0.6, 0.99, 1, 1.7, 2, 3.99, 4, 8, 8.01, 16.5, 31, 120];
  await hold(page, [
    ...radii.map((radius) => lens({ radius: px(radius) }, { spots: 2.5 })),
    ...['bubble', 'ring', 'cat-eye'].flatMap((bokeh) =>
      [0.7, 1.3, 3.2, 8, 23].map((radius) =>
        lens({ radius: px(radius), bokeh, blades: '3' }, { spots: 2.5 }),
      ),
    ),
    // 200% of the shorter side, on a copy 50 times smaller.
    lens({ radius: 200 }, { width: 330, height: 200, spots: 2.5 }),
  ]);
});

test('highlights bloom as they do on the CPU, light past white too', async ({
  page,
}) => {
  gpuTimeout(180_000);
  await start(page);
  await hold(page, [
    ...[0.7, 6, 20].flatMap((radius) => [
      lens({ radius: px(radius), highlights: 100 }),
      // A sky white all over, which its level at white leaves as it is.
      lens(
        { radius: px(radius), highlights: 100, highlightLevel: 255 },
        { sky: true },
      ),
      lens(
        { radius: px(radius), highlights: 60, highlightLevel: 230 },
        { sky: true, spots: 60 },
      ),
      lens({ radius: px(radius), highlights: 40, highlightLevel: 0 }),
    ]),
    ...[2.5, 60, 65504].flatMap((spots) =>
      BOKEHS.map((bokeh) =>
        lens({ radius: px(7.3), bokeh, highlights: 30 }, { spots }),
      ),
    ),
    ...[60, 65504].map((spots) =>
      lens({ radius: px(40), highlights: 30 }, { spots }),
    ),
  ]);
});

/** Lens by depth, over the stand-in's slope of depths. */
const depth = (given: Given, more: Omit<Case, 'given'> = {}): Case => ({
  given: { method: 'depth', ...given },
  ...more,
});

test('a lens blur by depth is the four blurs of it, mixed by the depth', async ({
  page,
}) => {
  gpuTimeout(240_000);
  await startWithModels(page, { items: ['depth'] });
  await hold(page, [
    // Its four copies all at full size, some of them, none of them.
    ...[2.1, 8, 13, 40].flatMap((radius) => [
      depth({ radius: px(radius) }, { spots: 2.5 }),
      depth(
        {
          radius: px(radius),
          focalDepth: 60,
          depthRange: 0,
          depthFade: 100,
          bokeh: 'cat-eye',
          highlights: 50,
        },
        { spots: 60 },
      ),
    ]),
    // No transition, all of it, nothing sharp but a depth, all sharp.
    depth({ radius: px(9), depthFade: 0, focalDepth: 33.3, highlights: 30 }),
    depth({ radius: px(9), depthFade: 0, depthRange: 0, focalDepth: 100 }),
    depth({ radius: px(9), depthRange: 100 }),
    depth({ radius: px(9), bokeh: 'ring', blades: '0', depthFade: 5 }),
    // Copies whose highlights bloom less than others'.
    depth({ radius: px(2.4), highlights: 100, depthFade: 90 }, { sky: true }),
  ]);
});

type Point = { x: number; y: number; in?: Point; out?: Point };
type Line = { closed: boolean; points: Point[] };

/** A line of `count` points, curved between them. */
const bent = (count: number, middle = 0.5, tall = 0.35, start = 0): Line => ({
  closed: false,
  points: Array.from({ length: count }, (_, k) => {
    const x = 0.05 + (0.9 * k) / (count - 1);
    const y = middle + tall * Math.sin(k * 1.1 + start);
    const reach = 0.3 / (count - 1);
    return {
      x,
      y,
      in: { x: x - reach, y: y - tall / 7 },
      out: { x: x + reach, y: y + tall / 7 },
    };
  }),
});
const straight = (...points: [number, number][]): Line => ({
  closed: false,
  points: points.map(([x, y]) => ({ x, y })),
});
/** A circle about, of four points. */
const round: Line = {
  closed: true,
  points: [
    [0.5, 0.2, 1, 0],
    [0.8, 0.5, 0, 1],
    [0.5, 0.8, -1, 0],
    [0.2, 0.5, 0, -1],
  ].map(([x, y, u, v]) => ({
    x,
    y,
    in: { x: x - 0.166 * u, y: y - 0.166 * v },
    out: { x: x + 0.166 * u, y: y + 0.166 * v },
  })),
};
const TWENTY = [bent(20)];
const FIVE_LINES = Array.from({ length: 5 }, (_, k) =>
  bent(5, 0.1 + 0.2 * k, 0.09, k),
);
const PATHS: Record<string, Line[]> = {
  straight: [straight([0.2, 0.5], [0.8, 0.5])],
  gentle: [bent(5)],
  twenty: TWENTY,
  round: [round],
  corner: [straight([0.1, 0.9], [0.5, 0.15], [0.9, 0.9])],
  two: [straight([0.1, 0.2], [0.9, 0.3]), straight([0.7, 0.9], [0.2, 0.8])],
  'five lines': FIVE_LINES,
  none: [],
};
const along = (
  path: Line[],
  distance: number,
  more: Omit<Case, 'given'> & { centered?: boolean } = {},
): Case => {
  const { centered = true, ...rest } = more;
  return { given: { method: 'path', path, distance, centered }, ...rest };
};

for (const [name, path] of Object.entries(PATHS)) {
  test(`a path blur follows its lines as on the CPU: ${name}`, async ({
    page,
  }) => {
    gpuTimeout(240_000);
    await start(page);
    // As far as the layer goes, 200% of the shorter side; along a line of
    // twenty points, past 60% the CPU's own floats give no one answer (a
    // millionth of a pixel at the start moves its end by pixels).
    const farthest = path === TWENTY ? 60 : 200;
    await hold(page, [
      along(path, 0.4, { spots: 2.5 }),
      along(path, 3, { spots: 600 }),
      along(path, 3, { spots: 600, centered: false }),
      along(path, 30, { spots: 2.5 }),
      along(path, farthest, { spots: 2.5, centered: false }),
      along(path, farthest, { spots: 60 }),
    ]);
  });
}

test('a path blur of light 65,504 times white, and as far as it goes along a bend, stays in its reach', async ({
  page,
}) => {
  gpuTimeout(120_000);
  await start(page);
  await hold(
    page,
    [TWENTY, PATHS.gentle, PATHS.corner].map((path) =>
      along(path, 10, { spots: 65504, reach: 30 + 2 }),
    ),
  );
  for (const centered of [true, false]) {
    const { finite } = await gate<Apart>(page, 'lens-check', {
      ...SIZE,
      ...along(TWENTY, 200, { spots: 2.5, centered }),
    });
    expect(finite).toBe(true);
  }
});

test('previews are blurred as the CPU blurs them', async ({ page }) => {
  gpuTimeout(180_000);
  await startWithModels(page, { items: ['depth'] });
  const scale = 2048 / 6000;
  // A radius under a pixel here, a pixel or more at full size: nothing to
  // blur, but the highlights bloom.
  await hold(
    page,
    [0.2, 0.3, 0.45, 1.1, 12].flatMap((radius) => [
      lens({ radius: px(radius), highlights: 100 }, { scale, spots: 2.5 }),
      depth(
        { radius: px(radius), highlights: 100, depthFade: 80 },
        { scale, spots: 2.5 },
      ),
    ]),
  );
});

test('pictures a pixel wide, and as wide as the GPU takes', async ({
  page,
}) => {
  gpuTimeout(300_000);
  await startWithModels(page, { items: ['depth'] });
  const side = await gate<number>(page, 'lens-side');
  const sizes = [
    { width: 1, height: 1 },
    { width: 1, height: 200 },
    { width: 200, height: 1 },
    { width: side, height: 64 },
    { width: 64, height: side },
  ];
  await hold(
    page,
    sizes.flatMap((size) => {
      const short = Math.min(size.width, size.height);
      // Two pixels where the picture is one wide: as far as 200% goes.
      const radius = (r: number) => Math.min(200, px(r, short));
      return [
        lens({ radius: radius(6), highlights: 40 }, { ...size, spots: 2.5 }),
        lens({ radius: radius(20), bokeh: 'cat-eye' }, { ...size, spots: 2.5 }),
        depth({ radius: radius(12), depthFade: 60 }, { ...size, spots: 2.5 }),
        along(PATHS.gentle, 60, { ...size, spots: 2.5 }),
      ];
    }),
  );
});

/* ---- Timed, when asked ---- */

const FULL = { width: 6000, height: 4000, scale: 1 };
const PREVIEW = { width: 2048, height: 1365, scale: 2048 / 6000 };
/** The heavy settings: 24 MP alone, of which 0.2% is 8 px and 0.8% 32. */
const FAR = { focalDepth: 0, depthRange: 0, depthFade: 100 };
const HEAVY: Record<string, Given> = {
  'path of twenty points 3%': { method: 'path', path: TWENTY, distance: 3 },
  'path of twenty points 30%': { method: 'path', path: TWENTY, distance: 30 },
  'path of five lines 3%': { method: 'path', path: FIVE_LINES, distance: 3 },
  'depth 8 px': { method: 'depth', radius: 0.2, ...FAR },
  'depth 32 px': { method: 'depth', radius: 0.8, ...FAR },
  'cat eye 8 px': { method: 'lens', radius: 0.2, bokeh: 'cat-eye' },
  'circle 8 px': { method: 'lens', radius: 0.2, blades: '0' },
};
/** The bench's own rows (`HEAVY_SETTINGS`, over its settings), at full size and on the preview. */
const BENCH = {
  radius: 3.625,
  curvature: 25,
  rotation: 90,
  highlights: 25,
  highlightLevel: 236.25,
};
const ROWS: Record<string, Given> = {
  'blur lens': { method: 'lens', ...BENCH },
  'blur lens 8 px': { method: 'lens', ...BENCH, radius: 0.2 },
  'blur lens by depth': {
    method: 'depth',
    ...BENCH,
    focalDepth: 25,
    depthRange: 36.25,
    depthFade: 47.5,
  },
  'blur path': { method: 'path', distance: 9.75 },
};
const TIMED: Record<
  string,
  { given: Given; width: number; height: number; scale: number }
> = Object.fromEntries([
  ...Object.entries(ROWS).flatMap(([name, given]) => [
    [name, { given, ...FULL }],
    [`${name}, preview`, { given, ...PREVIEW }],
  ]),
  ...Object.entries(HEAVY).map(([name, given]) => [name, { given, ...FULL }]),
]);

const { LENS_TIMES, LENS_TIMES_OUT, LENS_RUNS = '3' } = process.env;
if (LENS_TIMES) {
  test('the blurs timed', async ({ page }) => {
    test.setTimeout(0);
    await startWithModels(page, { instant: true, items: ['depth'] });
    const names =
      LENS_TIMES === 'all'
        ? Object.keys(TIMED)
        : LENS_TIMES.split(';').map((name) => name.trim());
    const timed: Record<string, unknown> = {};
    for (const name of names) {
      expect(Object.keys(TIMED)).toContain(name);
      const runs = Number(LENS_RUNS);
      timed[name] = await gate(page, 'lens-time', {
        ...TIMED[name],
        runs,
        warmups: runs > 1 ? 1 : 0,
      }).catch(String);
      console.log(`${name}: ${JSON.stringify(timed[name])}`);
      if (LENS_TIMES_OUT) {
        writeFileSync(LENS_TIMES_OUT, `${JSON.stringify(timed, null, 1)}\n`);
      }
    }
  });
}
