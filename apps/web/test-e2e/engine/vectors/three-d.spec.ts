import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  type Color,
  call,
  decode,
  type Exported,
  exported,
  newCanvas,
  type Point,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Illustrator's 3D and Materials, as an agent sets it (set_values with the
 * threeD values): a red square extruded and turned shows its front and a
 * darker side; the canvas and the SVG draw the same faces, as vectors.
 * Expand Appearance (path_ops expand) makes each face a path that draws
 * the same.
 */

/** RGB at `points` of a file. */
async function colorsOf(page: Page, file: Exported, points: Point[]) {
  const { pixels } = await decode(page, file, points);
  return pixels.map((pixel) => pixel.slice(0, 3) as Color);
}

const reddish = ([r, g, b]: Color) => r > g + 30 && r > b + 30;

/** Points across the middle row, left to right. */
const ROW: Point[] = Array.from({ length: 41 }, (_, i) => [
  0.1 + i * 0.02,
  0.5,
]);

/**
 * The faces an object is expanded into draw as it did: each in one color,
 * so a rounded surface a shade off, and past it only where it ends (an
 * edge's pixel, or a face as wide as the light runs there).
 */
function expectNearlyAs(after: Color[], before: Color[]) {
  const off = before.filter(
    (color, i) =>
      Math.max(...color.map((c, k) => Math.abs(c - after[i][k]))) > 16,
  );
  expect(off.length, off.join(' / ')).toBeLessThanOrEqual(3);
}

test('an extruded, turned square shows a lit front and a darker side, the same in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.3, 0.3, 0.4, 0.4),
  });
  await setValues(page, String(stepId), {
    threeD: 'extrude',
    threeDDepth: 25,
    threeDRotateX: 0,
    threeDRotateY: 50,
    threeDRotateZ: 0,
    threeDLightAngle: -90,
    threeDLightHeight: 20,
    threeDAmbient: 20,
    threeDHighlight: 0,
  });
  const png = await exported(page);
  const svg = await exported(page, { format: 'svg' });
  const canvas = await colorsOf(page, png, ROW);
  const drawn = canvas.filter(reddish);
  // Its front and a side, lit differently.
  const reds = drawn.map(([r]) => r);
  expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(40);
  // The SVG draws the same faces, as paths, no picture.
  const markup = svg.bytes.toString('utf8');
  expect(markup.match(/<path/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  expect(markup).not.toContain('<image');
  const inSvg = await colorsOf(page, svg, ROW);
  for (const [i, color] of canvas.entries()) {
    expect(
      Math.max(...color.map((c, k) => Math.abs(c - inSvg[i][k]))),
      `${ROW[i]}: ${color} / ${inSvg[i]}`,
    ).toBeLessThan(40);
  }

  // Revolved around its left edge: wider than the square was.
  await setValues(page, String(stepId), {
    threeD: 'revolve',
    threeDRotateY: 0,
    threeDRotateX: -20,
  });
  const ring = (await colorsOf(page, await exported(page), ROW)).filter(
    reddish,
  );
  expect(ring.length).toBeGreaterThan(drawn.length);
});

test('an inflated circle puffs: its middle lit, its rim in shade, a picture of it in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#ff0000',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  await setValues(page, String(stepId), {
    threeD: 'inflate',
    threeDDepth: 30,
    threeDVolume: 100,
    threeDRotateX: 0,
    threeDRotateY: 0,
    threeDRotateZ: 0,
    threeDLightAngle: 0,
    threeDLightHeight: 90,
    threeDAmbient: 20,
    threeDHighlight: 0,
  });
  const points: Point[] = [
    [0.5, 0.5],
    [0.27, 0.5],
    [0.2, 0.5],
  ];
  const [middle, rim, out] = await colorsOf(page, await exported(page), points);
  expect(middle[0]).toBeGreaterThan(230);
  expect(rim[0]).toBeLessThan(middle[0] - 60);
  expect(out).toEqual([255, 255, 255]);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).toContain('<image');
  const inSvg = await colorsOf(page, svg, points);
  for (const [i, color] of [middle, rim, out].entries()) {
    expect(
      Math.max(...color.map((c, k) => Math.abs(c - inSvg[i][k]))),
    ).toBeLessThan(4);
  }
});

test('a twisted, tapered extrusion draws the same faces on the canvas and in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.3, 0.3, 0.4, 0.4),
  });
  await setValues(page, String(stepId), {
    threeD: 'extrude',
    threeDDepth: 40,
    threeDTwist: 90,
    threeDTaper: 50,
    threeDRotateX: -30,
    threeDRotateY: 20,
  });
  const canvas = await colorsOf(page, await exported(page), ROW);
  expect(canvas.filter(reddish).length).toBeGreaterThan(10);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).not.toContain('<image');
  const inSvg = await colorsOf(page, svg, ROW);
  for (const [i, color] of canvas.entries()) {
    expect(
      Math.max(...color.map((c, k) => Math.abs(c - inSvg[i][k]))),
      `${ROW[i]}: ${color} / ${inSvg[i]}`,
    ).toBeLessThan(40);
  }
});

test('a beveled extrusion seen head on: its front, and a bevel round it lit otherwise', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  await setValues(page, String(stepId), {
    threeD: 'extrude',
    threeDDepth: 20,
    threeDBevel: 'classic',
    threeDBevelWidth: 8,
    threeDBevelHeight: 8,
    threeDRotateX: 0,
    threeDRotateY: 0,
    threeDRotateZ: 0,
    threeDLightAngle: -90,
    threeDLightHeight: 30,
    threeDAmbient: 20,
    threeDHighlight: 0,
  });
  // The middle of its front, its left bevel (toward the light) and its right one.
  const points: Point[] = [
    [0.5, 0.5],
    [0.27, 0.5],
    [0.73, 0.5],
  ];
  const canvas = await colorsOf(page, await exported(page), points);
  const [front, left, right] = canvas.map(([r]) => r);
  expect(left).toBeGreaterThan(right + 30);
  expect(Math.abs(front - left)).toBeGreaterThan(10);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString('utf8')).not.toContain('<image');
  const inSvg = await colorsOf(page, svg, points);
  for (const [i, color] of canvas.entries()) {
    expect(
      Math.max(...color.map((c, k) => Math.abs(c - inSvg[i][k]))),
    ).toBeLessThan(30);
  }
});

test('artwork mapped on a 3D front turns with it, kept inside, the same in SVG and expanded', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400);
  const art = await addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#0000ff',
    placement: box(0.05, 0.05, 0.1, 0.1),
  });
  await call(page, 'set_hidden', {
    photoId: null,
    id: String(art.layerId),
    hidden: true,
  });
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  await setValues(page, String(stepId), {
    threeD: 'extrude',
    threeDDepth: 20,
    threeDRotateX: 0,
    threeDRotateY: 0,
    threeDRotateZ: 0,
    threeDArt: String(art.layerId),
    threeDArtScale: 60,
  });
  // The front's middle shows the circle; its corner the front; past it, paper.
  const points: Point[] = [
    [0.5, 0.5],
    [0.28, 0.28],
    [0.1, 0.1],
  ];
  const blue = ([r, g, b]: Color) => b > 90 && r < 60 && g < 60;
  const [middle, corner, out] = await colorsOf(
    page,
    await exported(page),
    points,
  );
  expect(blue(middle)).toBe(true);
  expect(reddish(corner)).toBe(true);
  expect(out).toEqual([255, 255, 255]);
  const svg = await exported(page, { format: 'svg' });
  const markup = svg.bytes.toString('utf8');
  expect(markup).not.toContain('<image');
  expect(markup).toContain('<clipPath');
  const [svgMiddle, svgCorner] = await colorsOf(page, svg, points);
  expect(blue(svgMiddle)).toBe(true);
  expect(reddish(svgCorner)).toBe(true);

  // Turned, the circle goes with the front, still on it.
  await setValues(page, String(stepId), { threeDRotateY: 40 });
  const turned = await exported(page);
  const before = await colorsOf(page, turned, ROW);
  expect(blue(before[20])).toBe(true);

  // Expanded, the faces and the circle are plain paths that draw the same.
  const { stepIds } = (await call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId,
    action: 'expand',
    distance: null,
    join: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
  })) as { stepIds: string[] };
  expect(stepIds.length).toBeGreaterThan(2);
  const after = await colorsOf(page, await exported(page), ROW);
  expectNearlyAs(after, before);
});

test('a label wraps round a revolved bottle where it faces the eye, a picture of it in SVG', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 500, 500, '#ffffff');
  const art = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#0000ff',
    placement: box(0.05, 0.05, 0.2, 0.1),
  });
  await call(page, 'set_hidden', {
    photoId: null,
    id: String(art.layerId),
    hidden: true,
  });
  // A rectangle round its left edge: a cylinder, its front at x 0.45.
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    strokeWidth: 0,
    placement: box(0.45, 0.15, 0.2, 0.7),
  });
  await setValues(page, String(stepId), {
    threeD: 'revolve',
    threeDRotateX: -15,
    threeDArt: String(art.layerId),
    threeDArtScale: 40,
  });
  const blue = ([r, g, b]: Color) => b > 90 && r < 60 && g < 60;
  // The label on the bottle's middle; the bottle above and below it.
  const points: Point[] = [
    [0.45, 0.5],
    [0.45, 0.25],
    [0.45, 0.78],
  ];
  const drawn = await exported(page);
  const [middle, above, below] = await colorsOf(page, drawn, points);
  expect(blue(middle)).toBe(true);
  expect(reddish(above)).toBe(true);
  expect(reddish(below)).toBe(true);
  const svg = await exported(page, { format: 'svg' });
  expect(svg.bytes.toString()).toContain('<image');
  const [svgMiddle, svgAbove] = await colorsOf(page, svg, points);
  expect(blue(svgMiddle)).toBe(true);
  expect(reddish(svgAbove)).toBe(true);

  // Expanded, the faces and the label are plain paths that draw the same.
  const before = await colorsOf(page, drawn, ROW);
  await call(page, 'path_ops', {
    guides: null,
    photoId: null,
    stepId,
    action: 'expand',
    distance: null,
    join: null,
    tolerance: null,
    columns: null,
    rows: null,
    highlight: null,
    at: null,
    color: null,
    width: null,
  });
  const after = await colorsOf(page, await exported(page), ROW);
  // The label is one color there, as far round as the smooth one's middle.
  expect(after.map(blue)).toEqual(before.map(blue));
  expect(after.map(reddish)).toEqual(before.map(reddish));
});

/** The bottom half of the picture, as a vector mask. */
const BOTTOM_HALF = {
  mask: 'path',
  maskFeather: 0,
  maskPath: [
    {
      closed: true,
      points: [
        { x: 0, y: 0.5, in: null, out: null },
        { x: 1, y: 0.5, in: null, out: null },
        { x: 1, y: 1, in: null, out: null },
        { x: 0, y: 1, in: null, out: null },
      ],
    },
  ],
};

for (const on of ['shape', 'layer'] as const) {
  test(`a 3D shape with a vector mask on its ${on} stays vectors in SVG, clipped as on the canvas`, async ({
    page,
  }) => {
    await start(page);
    await newCanvas(page, 400, 400);
    // On a layer of its own, as add_layer puts it.
    const { stepId, layerId } = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: box(0.3, 0.3, 0.4, 0.4),
    });
    await setValues(page, String(stepId), {
      threeD: 'extrude',
      threeDDepth: 25,
      threeDRotateY: 30,
    });
    await setValues(
      page,
      String(on === 'shape' ? stepId : layerId),
      BOTTOM_HALF,
    );
    const points: Point[] = [
      [0.5, 0.4],
      [0.5, 0.6],
    ];
    const canvas = await colorsOf(page, await exported(page), points);
    expect(reddish(canvas[0])).toBe(false);
    expect(reddish(canvas[1])).toBe(true);
    const svg = await exported(page, { format: 'svg' });
    const markup = svg.bytes.toString('utf8');
    expect(markup).not.toContain('<image');
    expect(markup).toContain('<clipPath');
    const inSvg = await colorsOf(page, svg, points);
    expect(reddish(inSvg[0])).toBe(false);
    expect(reddish(inSvg[1])).toBe(true);
  });
}

for (const kind of ['extrude', 'revolve', 'inflate'] as const) {
  test(`expanding a square ${kind}d makes each face a path that draws the same`, async ({
    page,
  }) => {
    await start(page);
    await newCanvas(page, 400, 400);
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#ff0000',
      placement: box(0.3, 0.3, 0.4, 0.4),
    });
    await setValues(page, String(stepId), {
      threeD: kind,
      threeDDepth: 25,
      threeDRotateY: 50,
    });
    const before = await colorsOf(page, await exported(page), ROW);

    const { stepIds } = (await call(page, 'path_ops', {
      guides: null,
      photoId: null,
      stepId,
      action: 'expand',
      distance: null,
      join: null,
      tolerance: null,
      columns: null,
      rows: null,
      highlight: null,
      at: null,
      color: null,
      width: null,
    })) as { stepIds: string[] };
    expect(stepIds.length).toBeGreaterThan(2);
    const photo = JSON.stringify(await photoOf(page));
    expect(stepIds.every((id) => photo.includes(id))).toBe(true);
    expect(photo).not.toContain(String(stepId));
    expect(JSON.stringify(await photoOf(page, null, stepIds[0]))).toContain(
      'layer:path',
    );

    const after = await colorsOf(page, await exported(page), ROW);
    expectNearlyAs(after, before);
  });
}
