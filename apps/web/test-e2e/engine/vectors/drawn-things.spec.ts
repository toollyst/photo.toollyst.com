import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  exported,
  near,
  newCanvas,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Trees, frames and fire drawn from a number, a graph's columns made of a
 * picture, and a blend of two outlines of other points
 * (docs/build/items/N-31.md).
 */

const WHITE = [255, 255, 255];

const SELECT = {
  photoId: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
  how: 'replace',
};

test.beforeEach(async ({ page }) => {
  await start(page);
});

/** All a step's values. */
async function valuesOf(page: Page, id: string) {
  const { values } = await photoOf(page, null, id);
  return values as Record<string, unknown>;
}

const same = async (page: Page) => {
  const one = await exported(page, { format: null });
  return one.bytes.toString('base64');
};

test('a tree, a frame and a flame are the same for a number, and the first two are outlines in an SVG', async ({
  page,
}) => {
  for (const [kind, values, outlines] of [
    ['tree', { species: 'maple', seed: 7 }, true],
    ['picture-frame', { style: 'gilded' }, true],
    ['flame', { flame: 'rising', seed: 3 }, false],
  ] as const) {
    await newCanvas(page, 400, 300);
    const blank = await same(page);
    const { stepId } = await addLayer(page, `layer:${kind}`, values);
    const first = await same(page);
    expect(first).not.toBe(blank);
    await call(page, 'set_values', {
      photoId: null,
      stepId,
      values: { seed: 8 },
      props: null,
    });
    if (kind !== 'picture-frame') expect(await same(page)).not.toBe(first);
    await call(page, 'set_values', {
      photoId: null,
      stepId,
      values: { seed: 'seed' in values ? values.seed : 1 },
      props: null,
    });
    expect(await same(page)).toBe(first);
    const svg = (await exported(page, { format: 'svg' })).bytes.toString();
    if (outlines) expect(svg).not.toContain('<image');
    else expect(svg).toContain('<image');
  }
});

test('a frame goes round the edge and leaves the middle; a tree stands on the foot of its box', async ({
  page,
}) => {
  await newCanvas(page, 400, 300);
  await addLayer(page, 'layer:picture-frame', { style: 'black', size: 10 });
  const colors = await colorsAt(page, [
    [0.02, 0.5],
    [0.5, 0.96],
    [0.5, 0.5],
  ]);
  expect(near(colors[0], WHITE)).toBe(false);
  expect(near(colors[1], WHITE)).toBe(false);
  expect(near(colors[2], WHITE)).toBe(true);

  await newCanvas(page, 400, 300);
  await addLayer(page, 'layer:tree', {
    species: 'bare',
    placement: box(0.2, 0.1, 0.6, 0.8),
  });
  const trunk = await colorsAt(
    page,
    Array.from({ length: 40 }, (_, i): [number, number] => [
      0.3 + i * 0.01,
      0.88,
    ]),
  );
  expect(trunk.some((color) => !near(color, WHITE))).toBe(true);
  const [under] = await colorsAt(page, [[0.5, 0.93]]);
  expect(near(under, WHITE)).toBe(true);
});

const STACK = {
  graph: 'column',
  data: 'X\tA\nOne\t7\nTwo\t2',
  labels: false,
  values: false,
  legend: 'none',
  grid: false,
  axisAuto: false,
  axisMin: 0,
  axisMax: 8,
  divisions: 4,
  columnWidth: 50,
};

test('a graph’s columns are stacks of a picture, the last cut where the number ends, the same in an SVG', async ({
  page,
}) => {
  await newCanvas(page, 400, 400);
  // Half red and half blue, as wide as it is high.
  const made = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0, 0, 0.2, 0.1),
  });
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#0000ff', placement: box(0, 0.1, 0.2, 0.1) },
    made.layerId as string,
  );
  await call(page, 'set_hidden', {
    photoId: null,
    id: made.layerId,
    hidden: true,
  });
  const graph = await addLayer(page, 'layer:graph', {
    ...STACK,
    design: made.layerId,
    designEach: 2,
    placement: box(0, 0, 1, 1),
  });
  /** The column's colors up its middle, from its foot, one for each that is another. */
  const runs = async (format: 'svg' | null) => {
    const file = await exported(page, { format });
    const { pixels } = await decode(
      page,
      file,
      Array.from({ length: 180 }, (_, i): [number, number] => [
        0.3,
        0.99 - i * 0.0055,
      ]),
    );
    const out: string[] = [];
    for (const color of pixels) {
      const name = near(color, [255, 0, 0], 40)
        ? 'red'
        : near(color, [0, 0, 255], 40)
          ? 'blue'
          : null;
      if (name && out.at(-1) !== name) out.push(name);
    }
    return out;
  };
  // Three whole ones of two, and half of one: its lower half.
  const stacked = ['blue', 'red', 'blue', 'red', 'blue', 'red', 'blue'];
  expect(await runs(null)).toEqual(stacked);
  expect(await runs('svg')).toEqual(stacked);
  const svg = (await exported(page, { format: 'svg' })).bytes.toString();
  expect(svg).not.toContain('<image');

  // However it fills a column, the screen's and the SVG's are one.
  const grid = Array.from({ length: 400 }, (_, i): [number, number] => [
    0.05 + (i % 20) * 0.045,
    0.03 + Math.floor(i / 20) * 0.047,
  ]);
  for (const designFit of ['stretch', 'scale', 'slide']) {
    await setValues(page, graph.stepId as string, { designFit });
    const [screen, drawn] = [
      await colorsAt(page, grid),
      (await decode(page, await exported(page, { format: 'svg' }), grid))
        .pixels,
    ];
    const other = screen.filter((color, i) => !near(drawn[i], color, 24));
    expect(other.length, designFit).toBeLessThanOrEqual(2);
    expect(
      screen.filter((color) => near(color, [255, 0, 0], 24)).length,
    ).toBeGreaterThan(3);
  }
});

test('a star blends into a circle; letters blend only with letters', async ({
  page,
}) => {
  await newCanvas(page, 400, 200);
  const star = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#ff0000',
    placement: box(0.02, 0.2, 0.25, 0.5),
  });
  const circle = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.72, 0.2, 0.25, 0.5),
  });
  const { stepIds } = (await call(page, 'blend', {
    photoId: null,
    from: star.stepId,
    to: circle.stepId,
    count: 1,
  })) as { stepIds: string[] };
  const between = await valuesOf(page, stepIds[0]);
  const [{ closed, points }] = between.path as {
    closed: boolean;
    points: unknown[];
  }[];
  expect(closed).toBe(true);
  expect(points).toHaveLength(10);
  const [middle] = await colorsAt(page, [[0.5, 0.45]]);
  expect(near(middle, [128, 0, 128], 4)).toBe(true);

  const text = await addLayer(page, 'layer:text', { text: 'Hi' });
  expect(
    await call(page, 'blend', {
      photoId: null,
      from: star.stepId,
      to: text.stepId,
      count: 1,
    }),
  ).toMatchObject({ note: expect.stringContaining('only with letters') });
});

test('a selection drawn by pixels becomes a path of few points, within a pixel of its edge', async ({
  page,
}) => {
  await newCanvas(page, 1200, 900);
  // Grown, a circle is no outline any more: what is looked at is its pixels.
  await call(page, 'select_area', {
    ...SELECT,
    kind: 'ellipse',
    xy: [0.25, 1 / 6, 0.5, 2 / 3],
  });
  await call(page, 'selection', {
    photoId: null,
    action: 'smooth',
    amount: 1,
  });
  const { stepId } = (await call(page, 'selection', {
    photoId: null,
    action: 'path',
  })) as { stepId: string };
  const values = await valuesOf(page, stepId);
  const [{ points }] = values.path as {
    points: { x: number; y: number }[];
  }[];
  expect(points.length).toBeLessThanOrEqual(8);
  const placed = values.placement as {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  // All of them as far from the middle as the circle's edge is: 300.
  for (const { x, y } of points) {
    const away = Math.hypot(
      (placed.x + x * placed.width) * 1200 - 600,
      (placed.y + y * placed.height) * 900 - 450,
    );
    expect(Math.abs(away - 300)).toBeLessThan(1);
  }
});
