import type { Page } from '@playwright/test';

import { callTool, expect, stubEraseModel, test } from '../../fixtures';
import { colorsAt as outputColors } from '../agent';

/*
 * Retouching layers (clone stamp, healing brush, content-aware fill, dodge
 * and burn) keep their strokes and paint over the picture under them. No
 * screen offers them yet, so an agent does it, through the same edits a
 * screen will call (`retouchStroke`, `removeArea`).
 */

/** A canvas of one color with a shape on it, as the picture to retouch. */
async function canvas(
  page: Page,
  background: string,
  shape?: { shape: string; fill: string; box: number[] },
) {
  await page.goto('/');
  await callTool(page, 'new_canvas', {
    width: 400,
    height: 300,
    background,
    name: 'retouch',
    pages: null,
    gap: null,
  });
  if (!shape) return;
  const [x, y, width, height] = shape.box;
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: shape.shape,
        fill: shape.fill,
        placement: { x, y, width, height, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
}

const retouch = (page: Page, args: Record<string, unknown>) =>
  callTool(
    page,
    'retouch',
    {
      photoId: null,
      strokes: null,
      box: null,
      by: null,
      stepId: null,
      ...args,
    },
    'auto',
  );

/** The output's colors at fractions of its size, with the output shown. */
async function colorsAt(page: Page, points: [number, number][]) {
  return outputColors(page, points);
}

/** Within `by` on each channel. */
const near = (color: number[], target: number[], by = 12) =>
  color.every((value, c) => Math.abs(value - target[c]) <= by);

for (const [kind, how] of [
  ['remove', 'with the remove model'],
  ['fill', 'from the texture around, with no model'],
] as const) {
  test(`${kind} fills a box ${how}, and one undo brings it back`, async ({
    page,
  }) => {
    if (kind === 'remove') await stubEraseModel(page);
    await canvas(page, '#ffffff', {
      shape: 'ellipse',
      fill: '#ff0000',
      box: [0.45, 0.4, 0.1, 0.2],
    });
    expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], [255, 0, 0])).toBe(
      true,
    );

    const removed = await retouch(page, {
      kind,
      box: [0.42, 0.36, 0.16, 0.28],
    });
    expect(removed.data).toMatchObject({ changed: true });
    const [middle, edge] = await colorsAt(page, [
      [0.5, 0.5],
      [0.46, 0.45],
    ]);
    expect(near(middle, [255, 255, 255])).toBe(true);
    expect(near(edge, [255, 255, 255])).toBe(true);

    await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
    expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], [255, 0, 0])).toBe(
      true,
    );
  });
}

test('content-aware fill takes texture only from its sampling area', async ({
  page,
}) => {
  // Red on the left, blue on the right, a green spot in the red.
  await canvas(page, '#ff0000', {
    shape: 'rect',
    fill: '#0000ff',
    box: [0.5, 0, 0.5, 1],
  });
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'ellipse',
        fill: '#00ff00',
        placement: { x: 0.2, y: 0.4, width: 0.1, height: 0.2, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
  const { stepId } = (
    await retouch(page, { kind: 'fill', box: [0.15, 0.33, 0.2, 0.34] })
  ).data;
  // All around: the red round it.
  expect(near((await colorsAt(page, [[0.25, 0.5]]))[0], [255, 0, 0])).toBe(
    true,
  );
  // Only where painted, on the blue: blue.
  await callTool(
    page,
    'set_values',
    {
      photoId: null,
      stepId,
      values: {
        sampling: 'include',
        samplingStrokes: [
          {
            points: [0.75, 0.2, 0.75, 0.8],
            size: 20,
            erase: false,
            color: null,
            soft: null,
          },
        ],
      },
      props: null,
    },
    'auto',
  );
  const [filled, painted] = await colorsAt(page, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  expect(near(filled, [0, 0, 255])).toBe(true);
  // What is painted only says where to sample: it stays as it was.
  expect(near(painted, [0, 0, 255])).toBe(true);
});

test('the remove model fills things far apart each from what is round it', async ({
  page,
}) => {
  await stubEraseModel(page);
  // Blue on the left, yellow on the right, a red dot on each.
  await canvas(page, '#0000ff', {
    shape: 'rect',
    fill: '#ffff00',
    box: [0.5, 0, 0.5, 1],
  });
  for (const x of [0.2, 0.8]) {
    await callTool(
      page,
      'add_layer',
      {
        photoId: null,
        toolId: 'layer:shape',
        values: {
          shape: 'ellipse',
          fill: '#ff0000',
          placement: {
            x: x - 0.015,
            y: 0.48,
            width: 0.03,
            height: 0.04,
            rotation: 0,
          },
        },
        layerId: null,
      },
      'auto',
    );
  }
  // Both in one go, a dab on each.
  await retouch(page, {
    kind: 'remove',
    strokes: [
      { points: [0.2, 0.5], size: 6, from: null },
      { points: [0.8, 0.5], size: 6, from: null },
    ],
  });
  // The stand-in model fills with the mean color round the hole: from the
  // picture round each dot, not one mixed from both sides.
  const [left, right] = await colorsAt(page, [
    [0.2, 0.5],
    [0.8, 0.5],
  ]);
  expect(near(left, [0, 0, 255], 30)).toBe(true);
  expect(near(right, [255, 255, 0], 30)).toBe(true);
});

test('the remove model fills from close round the hole, at its full size', async ({
  page,
}) => {
  await stubEraseModel(page);
  // A red dot on blue, a little way from where yellow starts.
  await canvas(page, '#0000ff', {
    shape: 'rect',
    fill: '#ffff00',
    box: [0.5, 0, 0.5, 1],
  });
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'ellipse',
        fill: '#ff0000',
        placement: {
          x: 0.385,
          y: 0.48,
          width: 0.03,
          height: 0.04,
          rotation: 0,
        },
      },
      layerId: null,
    },
    'auto',
  );
  await retouch(page, {
    kind: 'remove',
    strokes: [{ points: [0.4, 0.5], size: 6, from: null }],
  });
  // The stand-in model fills with the mean color of what it is shown: blue
  // only, as it looks just round the hole (from twice its size it took in
  // yellow).
  const [filled] = await colorsAt(page, [[0.4, 0.5]]);
  expect(near(filled, [0, 0, 255], 30)).toBe(true);
});

test('the clone stamp copies a color from where it samples', async ({
  page,
}) => {
  await canvas(page, '#ffffff', {
    shape: 'rect',
    fill: '#0000ff',
    box: [0.1, 0.3, 0.2, 0.4],
  });
  const target: [number, number] = [0.7, 0.5];
  expect(near((await colorsAt(page, [target]))[0], [255, 255, 255])).toBe(true);

  const cloned = await retouch(page, {
    kind: 'clone',
    strokes: [{ points: [0.7, 0.45, 0.7, 0.55], size: 8, from: [0.2, 0.45] }],
  });
  expect(cloned.data.stepId).toEqual(expect.any(String));
  expect(near((await colorsAt(page, [target]))[0], [0, 0, 255])).toBe(true);

  // A second stroke on the same layer, then undo takes back only that one.
  const other: [number, number] = [0.7, 0.2];
  await retouch(page, {
    kind: 'clone',
    stepId: cloned.data.stepId,
    strokes: [{ points: [0.7, 0.2], size: 8, from: [0.2, 0.5] }],
  });
  const [first, second] = await colorsAt(page, [target, other]);
  expect(near(first, [0, 0, 255])).toBe(true);
  expect(near(second, [0, 0, 255])).toBe(true);
  await callTool(page, 'undo', { photoId: null, redo: false }, 'auto');
  const [kept, gone] = await colorsAt(page, [target, other]);
  expect(near(kept, [0, 0, 255])).toBe(true);
  expect(near(gone, [255, 255, 255])).toBe(true);
});

test('the clone stamp’s source can land flipped or bigger (Clone Source)', async ({
  page,
}) => {
  // Red then blue, side by side, meeting at x 0.2.
  await canvas(page, '#ffffff', {
    shape: 'rect',
    fill: '#ff0000',
    box: [0.1, 0.3, 0.1, 0.4],
  });
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'rect',
        fill: '#0000ff',
        placement: { x: 0.2, y: 0.3, width: 0.1, height: 0.4, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
  // Copied from where they meet, mirrored: blue lands left, red right
  // (the soft brush lets a little white in).
  await retouch(page, {
    kind: 'clone',
    strokes: [
      {
        points: [0.7, 0.5],
        size: 20,
        from: [0.2, 0.5],
        fromTransform: { width: -100 },
      },
    ],
  });
  const [left, right] = await colorsAt(page, [
    [0.675, 0.5],
    [0.725, 0.5],
  ]);
  expect(near(left, [0, 0, 255], 48), `${left}`).toBe(true);
  expect(near(right, [255, 0, 0], 48), `${right}`).toBe(true);

  // Twice as big: 20 px right of the start reads 10 px right of the source.
  await retouch(page, {
    kind: 'clone',
    strokes: [
      {
        points: [0.4, 0.5],
        size: 20,
        from: [0.2, 0.5],
        fromTransform: { width: 200, height: 200 },
      },
    ],
  });
  const [bigger] = await colorsAt(page, [[0.45, 0.5]]);
  expect(near(bigger, [0, 0, 255], 48), `${bigger}`).toBe(true);
});

test('spot healing takes a dot away on an even color', async ({ page }) => {
  await canvas(page, '#808080', {
    shape: 'ellipse',
    fill: '#000000',
    box: [0.49, 0.48, 0.02, 0.04],
  });
  expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], [0, 0, 0])).toBe(true);

  await retouch(page, {
    kind: 'spot',
    strokes: [{ points: [0.5, 0.5], size: 6, from: null }],
  });
  expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], [128, 128, 128])).toBe(
    true,
  );
});

test('spots finds the dust on an even color; healed, there is none left', async ({
  page,
}) => {
  await canvas(page, '#808080', {
    shape: 'ellipse',
    fill: '#404040',
    box: [0.29, 0.28, 0.01, 0.0133],
  });
  await callTool(
    page,
    'add_layer',
    {
      photoId: null,
      toolId: 'layer:shape',
      values: {
        shape: 'ellipse',
        fill: '#404040',
        placement: { x: 0.7, y: 0.6, width: 0.01, height: 0.0133, rotation: 0 },
      },
      layerId: null,
    },
    'auto',
  );
  const find = async () =>
    (
      await callTool(
        page,
        'spots',
        { photoId: null, sensitivity: null, most: null },
        'ask',
      )
    ).data.spots as { at: { x: number; y: number }; size: number }[];
  const spots = await find();
  // The two dots' middles, 4 px across.
  const middles = [
    [0.295, 0.2867],
    [0.705, 0.6067],
  ];
  expect(spots).toHaveLength(2);
  for (const [x, y] of middles) {
    expect(
      spots.some(
        ({ at }) => Math.abs(at.x - x) < 0.006 && Math.abs(at.y - y) < 0.008,
      ),
      `a spot at ${x}, ${y}: ${JSON.stringify(spots)}`,
    ).toBe(true);
  }
  // Each healed with a spot stroke a little wider than it.
  await retouch(page, {
    kind: 'spot',
    strokes: spots.map(({ at, size }) => ({
      points: [at.x, at.y],
      size: size * 100 * 2,
      from: null,
    })),
  });
  expect(await find()).toEqual([]);
});

test('the healing brush matches the color around the stroke', async ({
  page,
}) => {
  // Copying from the dark box onto the gray keeps the gray: only its
  // (flat) texture comes along.
  await canvas(page, '#808080', {
    shape: 'rect',
    fill: '#202020',
    box: [0.05, 0.05, 0.3, 0.9],
  });
  await retouch(page, {
    kind: 'heal',
    strokes: [{ points: [0.7, 0.5], size: 10, from: [0.2, 0.5] }],
  });
  expect(near((await colorsAt(page, [[0.7, 0.5]]))[0], [128, 128, 128])).toBe(
    true,
  );
});

test('dodge lightens and burn darkens where they are brushed', async ({
  page,
}) => {
  await canvas(page, '#808080');
  await retouch(page, {
    kind: 'dodge',
    strokes: [{ points: [0.3, 0.5], size: 15, from: null }],
  });
  await retouch(page, {
    kind: 'burn',
    strokes: [{ points: [0.7, 0.5], size: 15, from: null }],
  });
  const [light, dark, untouched] = await colorsAt(page, [
    [0.3, 0.5],
    [0.7, 0.5],
    [0.5, 0.1],
  ]);
  expect(light[0]).toBeGreaterThan(150);
  expect(dark[0]).toBeLessThan(105);
  expect(near(untouched, [128, 128, 128], 4)).toBe(true);
});
