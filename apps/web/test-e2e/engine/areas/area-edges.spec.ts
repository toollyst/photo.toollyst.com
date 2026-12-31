import type { Page } from '@playwright/test';

import { expect, stubPaper, test } from '../../fixtures';
import { maskOf } from '../../selection/selection';
import { addLayer, call, exported, newCanvas, start } from '../agent';

/*
 * The very pixels of a selection past the picture's edge, of one with a
 * hard edge, and of one on a photo that is cropped, read from the mask made
 * of it: a black layer over white, so a pixel's darkness is how much of it
 * is selected. Each is held against the shape itself, as worked out.
 */

const W = 300;
const H = 200;

/** The selection's mask with each pixel in it by half or more all in, the rest out: its digest, as `maskOf`'s. */
const digestOfHalves = (page: Page) =>
  page.evaluate(async () => {
    const mask = await (
      window as unknown as {
        __photoE2E: { selectionMask(): Promise<{ data: Uint8Array } | null> };
      }
    ).__photoE2E.selectionMask();
    if (!mask) return null;
    const halves = mask.data.map((value) => (value >= 128 ? 255 : 0));
    const digest = await crypto.subtle.digest('SHA-256', halves);
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
  });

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
 * How far the finished picture is from what `shape` truly covers of each
 * pixel, told by 16 × 16 points in it: at most (`off`), and on average over
 * the pixels of the edge, neither all nor nothing in one or the other
 * (`mean`). How many pixels are neither all nor nothing (`between`) and all
 * black, and how far the layer's mask is from the selection's own (`apart`).
 * Not held against a canvas: browsers share out a curve's or a slant's edge
 * their own way, off by as much themselves.
 */
async function against(page: Page, shape: Drawn) {
  const file = await exported(page);
  return page.evaluate(
    async ({ data, type, shape }) => {
      const FINE = 16;
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type }));
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext('2d');
      if (!context) throw new Error('no canvas');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0);
      const drawn = context.getImageData(0, 0, width, height).data;

      /** Where the shape (none has a dent) is along a level line. */
      const along = (y: number): [number, number] | null => {
        if (shape.kind === 'lasso') {
          const at = shape.points.flatMap(([x1, y1], i, all) => {
            const [x2, y2] = all[(i + 1) % all.length];
            return y1 < y === y2 < y
              ? []
              : [x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)];
          });
          return at.length ? [Math.min(...at), Math.max(...at)] : null;
        }
        const [left, top, w, h] = shape.box;
        const down = (y - top - h / 2) / (h / 2);
        if (Math.abs(down) >= 1) return null;
        const half =
          (w / 2) * (shape.kind === 'rect' ? 1 : Math.sqrt(1 - down * down));
        return [left + w / 2 - half, left + w / 2 + half];
      };
      const points = new Uint16Array(width * height);
      for (let line = 0; line < height * FINE; line++) {
        const span = along((line + 0.5) / FINE);
        if (!span) continue;
        const from = Math.max(0, Math.ceil(span[0] * FINE - 0.5));
        const to = Math.min(width * FINE, Math.ceil(span[1] * FINE - 0.5));
        const row = Math.floor(line / FINE) * width;
        for (let i = from; i < to; i++) points[row + Math.floor(i / FINE)]++;
      }

      const own = await (
        window as unknown as {
          __photoE2E: {
            selectionMask(): Promise<{ data: Uint8Array } | null>;
          };
        }
      ).__photoE2E.selectionMask();
      if (!own) throw new Error('nothing is selected');

      let [off, sum, edge, between, black, apart] = [0, 0, 0, 0, 0, 0];
      for (let p = 0; p < points.length; p++) {
        const is = 255 - drawn[p * 4];
        const should = (points[p] / FINE ** 2) * 255;
        const by = Math.abs(is - should);
        off = Math.max(off, by);
        const whole = (value: number) => value === 0 || value === 255;
        if (!whole(is) || !whole(should)) {
          edge++;
          sum += by;
        }
        if (!whole(is)) between++;
        if (is === 255) black++;
        apart = Math.max(apart, Math.abs(is - own.data[p]));
      }
      const mean = edge ? sum / edge : 0;
      return { width, height, off, mean, edge, between, black, apart };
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
  ['an ellipse off the right', { kind: 'ellipse', box: [180, 30, 240, 140] }],
  [
    'an ellipse many times the picture',
    { kind: 'ellipse', box: [-900, 60, 2100, 1800] },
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
  [
    'a lasso with a corner far past the top',
    {
      kind: 'lasso',
      points: [
        [150, -952],
        [240, 260],
        [60, 260],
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
    const mask = await against(page, shape);
    expect(mask.off).toBeLessThanOrEqual(shape.kind === 'rect' ? 0 : 128);
    expect(mask.mean).toBeLessThanOrEqual(shape.kind === 'rect' ? 0 : 40);
    expect(mask.apart).toBe(0);
    expect(mask.black).toBeGreaterThan(0);
  });
}

test('a selection without a smooth edge is all or nothing at each pixel, moved and on a turned layer too', async ({
  page,
}) => {
  await canvas(page);
  const ellipse: Drawn = { kind: 'ellipse', box: [41, 32, 173, 121] };
  // The smooth one, cut at the half.
  await select(page, asked(ellipse));
  const cut = await digestOfHalves(page);
  await select(page, { ...asked(ellipse), antialias: false });
  expect((await maskOf(page))?.digest).toBe(cut);
  const stepId = await masked(page);
  const hard = await against(page, ellipse);
  expect(hard).toMatchObject({ between: 0, apart: 0 });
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
