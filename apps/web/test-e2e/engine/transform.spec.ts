import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  photoOf,
  refused,
  start,
  textOf,
  undo,
} from './agent';

/*
 * Moving, scaling and turning several things as one, and bending them:
 * mirror, slant, perspective, warp and liquify. Ported from
 * canvas-group.spec.ts and distort.spec.ts, without their screens: the
 * edits are the ones a screen will call, and the checks read the stored
 * boxes and the exported file.
 */

type Box = { x: number; y: number; width: number; height: number };

const round = (n: number) => Math.round(n * 1000) / 1000;

/** A red rectangle, on its own layer or on `layerId`; its step and layer. */
async function rect(page: Page, at: Box, layerId: string | null = null) {
  const data = await addLayer(
    page,
    'layer:shape',
    { placement: { ...at, rotation: 0 }, fill: '#ff0000' },
    layerId,
  );
  return { stepId: data.stepId as string, layerId: data.layerId as string };
}

/** Every shape's stored box, left to right. */
async function boxes(page: Page): Promise<Box[]> {
  const photo = await photoOf(page, null, 'layers');
  return [
    ...JSON.stringify(photo).matchAll(
      /"placement":\{"x":(-?[\d.e-]+),"y":(-?[\d.e-]+),"width":([\d.e-]+),"height":([\d.e-]+)/g,
    ),
  ]
    .map(([, x, y, width, height]) => ({
      x: Number(x),
      y: Number(y),
      width: Number(width),
      height: Number(height),
    }))
    .sort((a, b) => a.x - b.x);
}

const transform = (page: Page, ids: string[], args: Record<string, unknown>) =>
  call(page, 'transform', {
    photoId: null,
    ids,
    to: null,
    by: null,
    scale: null,
    rotate: null,
    ...args,
  });

test('a vector mask moves and turns with its layer', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const { stepId, layerId } = await rect(page, box(0.1, 0.1, 0.3, 0.3));
  // Only the rectangle's bottom half shows.
  const corner = (x: number, y: number) => ({ x, y, in: null, out: null });
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: {
      mask: 'path',
      maskFeather: 0,
      maskPath: [
        {
          closed: true,
          points: [
            corner(0, 0.25),
            corner(1, 0.25),
            corner(1, 1),
            corner(0, 1),
          ],
        },
      ],
    },
    props: null,
  });
  const red = ([r, g]: number[]) => r > 200 && g < 60;
  await transform(page, [layerId], { by: [0.5, 0] });
  const [top, bottom, left] = await colorsAt(page, [
    [0.75, 0.15],
    [0.75, 0.35],
    [0.25, 0.35],
  ]);
  expect(red(top)).toBe(false);
  expect(red(bottom)).toBe(true);
  expect(red(left)).toBe(false);

  // Turned upside down, its shown half is on top.
  await transform(page, [stepId], { rotate: 180 });
  const [over, under] = await colorsAt(page, [
    [0.75, 0.15],
    [0.75, 0.35],
  ]);
  expect(red(over)).toBe(true);
  expect(red(under)).toBe(false);
});

test.describe('several as one', () => {
  test('moved together in one undo, sizes kept', async ({ page }) => {
    await start(page);
    await newCanvas(page, 1000, 800);
    const a = await rect(page, box(0.1, 0.1, 0.2, 0.2));
    const b = await rect(page, box(0.6, 0.5, 0.2, 0.2));
    await transform(page, [a.layerId, b.layerId], { by: [0.1, 0.05] });
    const after = await boxes(page);
    expect(after.map((each) => round(each.x))).toEqual([0.2, 0.7]);
    expect(after.map((each) => round(each.y))).toEqual([0.15, 0.55]);
    expect(after.map((each) => round(each.width))).toEqual([0.2, 0.2]);

    await undo(page);
    expect((await boxes(page)).map((each) => round(each.x))).toEqual([
      0.1, 0.6,
    ]);
  });

  test('scaled about the box around them all', async ({ page }) => {
    await start(page);
    await newCanvas(page, 1000, 800);
    const a = await rect(page, box(0.1, 0.1, 0.2, 0.2));
    const b = await rect(page, box(0.5, 0.1, 0.2, 0.2));
    const moved = await transform(page, [a.layerId, b.layerId], {
      by: [0, 0.2],
      scale: 0.5,
    });
    expect(moved).toMatchObject({ changed: true });
    // The box around them (0.1–0.7) halves about its middle, then moves down.
    const after = await boxes(page);
    expect(after.map((each) => round(each.x))).toEqual([0.25, 0.45]);
    expect(after.map((each) => round(each.y))).toEqual([0.35, 0.35]);
    expect(after.map((each) => round(each.width))).toEqual([0.1, 0.1]);
  });

  test('a layer moves with everything on it', async ({ page }) => {
    await start(page);
    await newCanvas(page, 1000, 800);
    const { layerId } = await rect(page, box(0.1, 0.1, 0.2, 0.2));
    await rect(page, box(0.5, 0.5, 0.2, 0.2), layerId);
    await transform(page, [layerId], { by: [0.1, 0] });
    expect((await boxes(page)).map((each) => round(each.x))).toEqual([
      0.2, 0.6,
    ]);
  });
});

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

/** Near a color, as encoding and soft edges leave it. */
const near = (pixel: number[], color: number[]) =>
  pixel.every((value, i) => Math.abs(value - color[i]) < 40);

/** A red picture to place, then the white canvas being edited. */
async function canvases(page: Page) {
  await start(page);
  const red = await newCanvas(page, 200, 200, '#ff0000', 'red');
  const white = await newCanvas(page, 400, 300, '#ffffff', 'white');
  return { red, white };
}

const reshape = (page: Page, args: Record<string, unknown>) =>
  call(page, 'reshape', {
    photoId: null,
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane: null,
    ...args,
  });

test.describe('each on its own, and lined up to a key', () => {
  test('Transform Each scales and turns every item about itself', async ({
    page,
  }) => {
    await start(page);
    await newCanvas(page, 1000, 1000);
    const a = await rect(page, box(0.1, 0.1, 0.2, 0.2));
    const b = await rect(page, box(0.6, 0.5, 0.2, 0.2));
    await transform(page, [a.layerId, b.layerId], {
      each: {
        scale: [50, 50],
        move: null,
        rotate: null,
        flip: null,
        origin: null,
        random: false,
        seed: null,
      },
    });
    const after = await boxes(page);
    // Each kept its own middle.
    expect(after.map((each) => round(each.x + each.width / 2))).toEqual([
      0.2, 0.7,
    ]);
    expect(after.map((each) => round(each.width))).toEqual([0.1, 0.1]);
  });

  test('lines text up by its letters, not the box they fill', async ({
    page,
  }) => {
    await start(page);
    await newCanvas(page, 1000, 1000);
    const key = await rect(page, box(0.1, 0.1, 0.1, 0.1));
    // Short text placed anywhere fills its box's height, so it is drawn
    // narrower than the wide box, in its middle.
    const text = await addLayer(page, 'layer:text', {
      text: 'Hi',
      position: 'free',
      color: '#000000',
      placement: { ...box(0.1, 0.5, 0.8, 0.1), rotation: 0 },
    });
    await call(page, 'align', {
      photoId: null,
      ids: [text.stepId],
      how: 'left',
      to: key.layerId,
    });
    const wide = (await boxes(page)).find((each) => round(each.width) === 0.8);
    // The box moved left so that the letters start at the key's edge.
    expect(wide?.x).toBeLessThan(0);
  });

  test('lines up to a key item, spaced exactly apart', async ({ page }) => {
    await start(page);
    await newCanvas(page, 1000, 1000);
    const a = await rect(page, box(0.05, 0.1, 0.1, 0.1));
    const key = await rect(page, box(0.4, 0.4, 0.2, 0.2));
    const c = await rect(page, box(0.8, 0.7, 0.1, 0.1));
    const ids = [a.layerId, key.layerId, c.layerId];
    await call(page, 'align', {
      photoId: null,
      ids,
      how: 'top',
      to: key.layerId,
    });
    expect((await boxes(page)).map((each) => round(each.y))).toEqual([
      0.4, 0.4, 0.4,
    ]);
    await call(page, 'align', {
      photoId: null,
      ids,
      how: 'distribute-horizontal',
      to: key.layerId,
      spacing: 50,
    });
    const [left, middle, right] = await boxes(page);
    expect(round(middle.x)).toBe(0.4);
    expect(round(left.x + left.width)).toBe(0.35);
    expect(round(right.x)).toBe(0.65);
  });
});

test.describe('flip and skew', () => {
  test('mirrors items as one, about the box around them', async ({ page }) => {
    await canvases(page);
    const red = await rect(page, box(0.1, 0.4, 0.2, 0.2));
    const blue = (
      await addLayer(page, 'layer:shape', {
        shape: 'rect',
        fill: '#0000ff',
        placement: box(0.6, 0.4, 0.2, 0.2),
      })
    ).stepId as string;
    const flipped = await reshape(page, {
      ids: [red.stepId, blue],
      flip: 'horizontal',
    });
    expect(flipped).toMatchObject({ changed: true });
    const [left, right] = await colorsAt(page, [
      [0.2, 0.5],
      [0.7, 0.5],
    ]);
    expect(near(left, [0, 0, 255])).toBe(true);
    expect(near(right, RED)).toBe(true);
  });

  test('slants a shape about its middle', async ({ page }) => {
    await canvases(page);
    const bar = await rect(page, box(0.4, 0.2, 0.2, 0.6));
    await reshape(page, { ids: [bar.stepId], skew: [45, 0] });
    // 45° across: the top leans left and the bottom right, by the height.
    const [top, topMiddle, bottom, bottomMiddle] = await colorsAt(page, [
      [0.3, 0.25],
      [0.5, 0.25],
      [0.7, 0.75],
      [0.5, 0.75],
    ]);
    expect(near(top, RED)).toBe(true);
    expect(near(topMiddle, WHITE)).toBe(true);
    expect(near(bottom, RED)).toBe(true);
    expect(near(bottomMiddle, WHITE)).toBe(true);
  });
});

test.describe('perspective and warp', () => {
  test('draws a picture into four corners, and takes them off again', async ({
    page,
  }) => {
    const { red } = await canvases(page);
    const image = (
      await addLayer(page, 'layer:image', {
        photos: [red],
        placement: box(0.25, 0.25, 0.5, 0.5),
      })
    ).stepId as string;
    const bent = await reshape(page, {
      ids: [image],
      corners: [0.45, 0.1, 0.55, 0.1, 0.9, 0.9, 0.1, 0.9],
    });
    expect(bent).toMatchObject({ changed: true, did: 'Distort' });
    expect(textOf(await photoOf(page, null, 'layers'))).toContain('"corners"');
    // A trapezoid: narrow at the top, wide at the bottom.
    const [topSide, topMiddle, bottomSide, outside] = await colorsAt(page, [
      [0.3, 0.15],
      [0.5, 0.15],
      [0.2, 0.85],
      [0.05, 0.5],
    ]);
    expect(near(topSide, WHITE)).toBe(true);
    expect(near(topMiddle, RED)).toBe(true);
    expect(near(bottomSide, RED)).toBe(true);
    expect(near(outside, WHITE)).toBe(true);
    const off = await reshape(page, { ids: [image], corners: [] });
    expect(off).toMatchObject({ did: 'Remove perspective' });
  });

  test('draws a whole layer into four corners, as a smart object', async ({
    page,
  }) => {
    await canvases(page);
    // Red over the whole layer, so the layer's picture is what shows.
    const { layerId } = await rect(page, box(0, 0, 1, 1));
    const bent = await reshape(page, {
      ids: [layerId],
      corners: [0.45, 0.1, 0.55, 0.1, 0.9, 0.9, 0.1, 0.9],
    });
    expect(bent).toMatchObject({ changed: true, did: 'Distort' });
    // The layer's whole picture, a trapezoid now.
    const [topSide, topMiddle, bottomSide] = await colorsAt(page, [
      [0.3, 0.15],
      [0.5, 0.15],
      [0.2, 0.85],
    ]);
    expect(near(topSide, WHITE)).toBe(true);
    expect(near(topMiddle, RED)).toBe(true);
    expect(near(bottomSide, RED)).toBe(true);
  });

  test('bends a picture with a ready-made warp', async ({ page }) => {
    const { red } = await canvases(page);
    const image = (
      await addLayer(page, 'layer:image', {
        photos: [red],
        fit: 'stretch',
        placement: box(0.25, 0.4, 0.5, 0.3),
      })
    ).stepId as string;
    await reshape(page, {
      ids: [image],
      warp: { style: 'arch', bend: 100, mesh: null },
    });
    // An arch lifts the middle above where the top edge was; the corners stay.
    const [lifted, corner] = await colorsAt(page, [
      [0.5, 0.33],
      [0.27, 0.33],
    ]);
    expect(near(lifted, RED)).toBe(true);
    expect(near(corner, WHITE)).toBe(true);
  });
});

test('liquify pushes the picture along a stroke', async ({ page }) => {
  await canvases(page);
  await rect(page, box(0.45, 0.1, 0.1, 0.8));
  const [before] = await colorsAt(page, [[0.65, 0.5]]);
  expect(near(before, WHITE)).toBe(true);
  const made = await call(page, 'liquify', {
    photoId: null,
    stepId: null,
    strokes: [
      {
        mode: 'push',
        size: 30,
        strength: 100,
        points: [0.5, 0.5, 0.6, 0.5, 0.7, 0.5],
      },
    ],
  });
  expect(made).toMatchObject({ changed: true });
  const [pushed, above] = await colorsAt(page, [
    [0.65, 0.5],
    [0.65, 0.15],
  ]);
  expect(near(pushed, RED)).toBe(true);
  // Outside the brush nothing moved.
  expect(near(above, WHITE)).toBe(true);
});

test('Replace Contents: a layer holds a picture instead, then its Pixels another', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#ffffff');
  const picture = (width: number, height: number, color: string) =>
    page.evaluate(
      async ([width, height, color]) => {
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext(
          '2d',
        ) as OffscreenCanvasRenderingContext2D;
        context.fillStyle = color;
        context.fillRect(0, 0, width, height);
        const bytes = new Uint8Array(
          await (
            await canvas.convertToBlob({ type: 'image/png' })
          ).arrayBuffer(),
        );
        return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
      },
      [width, height, color] as const,
    );
  const red = await rect(page, { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  const replace = async (href: string) =>
    call(page, 'layer', {
      photoId: null,
      id: red.layerId,
      action: 'replace',
      with: [href],
      name: null,
    });
  // A square, as large as the 400 × 300 canvas holds: 50–350 px across.
  const square = await replace(await picture(100, 100, '#0000ff'));
  expect(
    await colorsAt(page, [
      [0.2, 0.5],
      [0.05, 0.5],
    ]),
  ).toEqual([
    [0, 0, 255],
    [255, 255, 255],
  ]);
  // The layer holds only Pixels now: a wide one goes in their box.
  const wide = await replace(await picture(200, 100, '#00ff00'));
  expect(wide.stepId).toBe(square.stepId);
  expect(
    await colorsAt(page, [
      [0.5, 0.5],
      [0.5, 0.15],
    ]),
  ).toEqual([
    [0, 255, 0],
    [255, 255, 255],
  ]);
  expect(
    await refused(page, 'layer', {
      photoId: null,
      id: red.layerId,
      action: 'replace',
      with: ['not a picture'],
      name: null,
    }),
  ).toContain('data: address');
});
