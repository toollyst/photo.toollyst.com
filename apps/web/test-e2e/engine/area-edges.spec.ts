import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../fixtures';
import { addLayer, call, exported, newCanvas, start } from './agent';

/*
 * The very pixels of a selection past the picture's edge, of one with a
 * hard edge, and of one on a photo that is cropped, read from the mask made
 * of it: a black layer over white, so a pixel's darkness is how much of it
 * is selected. Each is held against the same shape drawn on a canvas far
 * larger than the picture and cut to it.
 */

const W = 300;
const H = 200;

type Drawn =
  | { kind: 'rect' | 'ellipse'; box: [number, number, number, number] }
  | { kind: 'lasso'; points: [number, number][] };

const NONE = {
  photoId: null,
  how: 'replace',
  xy: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
};

const select = (page: Page, args: Record<string, unknown>) =>
  call(page, 'select_area', { ...NONE, ...args });

/** A shape in the picture's pixels as select_area takes it. */
const asked = (shape: Drawn) => ({
  kind: shape.kind,
  xy:
    shape.kind === 'lasso'
      ? shape.points.flatMap(([x, y]) => [x / W, y / H])
      : [
          shape.box[0] / W,
          shape.box[1] / H,
          shape.box[2] / W,
          shape.box[3] / H,
        ],
});

async function canvas(page: Page) {
  await stubPaper(page);
  await start(page);
  await newCanvas(page, W, H, '#ffffff');
}

/** A black fill masked by the selection; its step. */
async function masked(page: Page) {
  const { stepId } = await addLayer(page, 'layer:fill', { color: '#000000' });
  await call(page, 'selection', {
    photoId: null,
    action: 'mask',
    ids: [stepId],
    amount: null,
    color: null,
    refine: null,
  });
  return stepId;
}

/**
 * How far the finished picture is from `shape` drawn whole on a canvas nine
 * times the picture's size (`off` at most, `apart` pixels by more than a
 * level), and how many pixels are neither all nor nothing (`between`).
 */
async function against(page: Page, shape: Drawn | null) {
  const file = await exported(page);
  return page.evaluate(
    async ({ data, type, shape }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = bitmap;
      const read = (source: CanvasImageSource, x: number, y: number) => {
        const context = new OffscreenCanvas(width, height).getContext('2d');
        if (!context) throw new Error('no canvas');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
        context.drawImage(source, x, y);
        return context.getImageData(0, 0, width, height).data;
      };
      const is = read(bitmap, 0, 0);
      const large = new OffscreenCanvas(width * 3, height * 3);
      const context = large.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.translate(width, height);
      context.beginPath();
      if (shape?.kind === 'lasso') {
        for (const [x, y] of shape.points) context.lineTo(x, y);
      } else if (shape) {
        const [x, y, w, h] = shape.box;
        if (shape.kind === 'rect') context.rect(x, y, w, h);
        else {
          context.ellipse(
            x + w / 2,
            y + h / 2,
            w / 2,
            h / 2,
            0,
            0,
            Math.PI * 2,
          );
        }
      }
      context.fill();
      const should = read(large, -width, -height);
      let off = 0;
      let apart = 0;
      let between = 0;
      let black = 0;
      for (let i = 0; i < is.length; i += 4) {
        const by = Math.abs(is[i] - should[i]);
        off = Math.max(off, by);
        if (by > 1) apart++;
        if (is[i] > 0 && is[i] < 255) between++;
        if (is[i] === 0) black++;
      }
      return { width, height, off, apart, between, black };
    },
    { data: file.base64, type: file.mimeType, shape },
  );
}

const PAST: [name: string, shape: Drawn][] = [
  ['a rectangle off the left', { kind: 'rect', box: [-60, 40, 160, 90] }],
  [
    'a rectangle a sliver of which shows',
    { kind: 'rect', box: [298, 0, 300, 200] },
  ],
  [
    'an ellipse off the left and top',
    { kind: 'ellipse', box: [-80, -50, 260, 180] },
  ],
  [
    'an ellipse larger than the picture',
    { kind: 'ellipse', box: [-60, -90, 420, 380] },
  ],
  [
    'a lasso off every side',
    {
      kind: 'lasso',
      points: [
        [-100, 100],
        [150, -80],
        [400, 100],
        [150, 280],
      ],
    },
  ],
];

for (const [name, shape] of PAST) {
  test(`the mask of ${name} is the whole shape cut by the picture`, async ({
    page,
  }) => {
    await canvas(page);
    await select(page, asked(shape));
    await masked(page);
    const { off, apart, black } = await against(page, shape);
    // The browser splits a curve or a slant cut by the canvas's edge its own
    // way: a few pixels of the edge come out up to an eighth of a pixel off.
    expect(off).toBeLessThanOrEqual(shape.kind === 'rect' ? 0 : 32);
    expect(apart).toBeLessThanOrEqual(shape.kind === 'rect' ? 0 : 25);
    expect(black).toBeGreaterThan(0);
  });
}

test('a selection without a smooth edge is all or nothing at each pixel, moved and on a turned layer too', async ({
  page,
}) => {
  await canvas(page);
  const ellipse: Drawn = { kind: 'ellipse', box: [41, 32, 173, 121] };
  await select(page, { ...asked(ellipse), antialias: false });
  const stepId = await masked(page);
  const hard = await against(page, ellipse);
  expect(hard.between).toBe(0);
  expect(hard.off).toBeLessThanOrEqual(128);
  await call(page, 'remove', { photoId: null, id: stepId });

  await call(page, 'selection', {
    photoId: null,
    action: 'transform',
    ids: null,
    amount: null,
    color: null,
    refine: null,
    transform: { x: 20 / W, y: -10 / H },
  });
  const layer = await masked(page);
  const moved = await against(page, {
    kind: 'ellipse',
    box: [61, 22, 173, 121],
  });
  expect(moved.between).toBe(0);
  expect(moved.black).toBe(hard.black);
  await call(page, 'remove', { photoId: null, id: layer });

  // A shape turned and slanted, masked by it: cut where the selection is on the photo.
  const { stepId: shape } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: { x: -1, y: -1, width: 3, height: 3, rotation: 30, skewX: 20 },
  });
  await call(page, 'selection', {
    photoId: null,
    action: 'mask',
    ids: [shape],
    amount: null,
    color: null,
    refine: null,
  });
  const turned = await against(page, {
    kind: 'ellipse',
    box: [61, 22, 173, 121],
  });
  expect(turned.between).toBe(0);
  expect(turned.black).toBe(hard.black);
});

test('a selection stays on the photo’s pixels as the canvas is cropped and put back', async ({
  page,
}) => {
  await canvas(page);
  await select(page, asked({ kind: 'rect', box: [101, 53, 87, 61] }));
  const crop = (await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:crop',
    values: {
      aspect: 'free',
      area: { x: 40 / W, y: 20 / H, width: 199 / W, height: 133 / H },
    },
    layerId: null,
  })) as { stepId: string };
  let stepId = await masked(page);
  const cut = await against(page, { kind: 'rect', box: [61, 33, 87, 61] });
  expect(cut).toMatchObject({ width: 199, height: 133, off: 0, between: 0 });
  await call(page, 'remove', { photoId: null, id: stepId });
  await call(page, 'remove', { photoId: null, id: crop.stepId });
  stepId = await masked(page);
  const back = await against(page, { kind: 'rect', box: [101, 53, 87, 61] });
  expect(back).toMatchObject({ width: W, height: H, off: 0, between: 0 });
});
