import type { Page } from '@playwright/test';

import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  openImage,
  start,
} from '../agent';

/*
 * Photoshop's Patch tool and Content-Aware Move as an agent uses them: a
 * patch layer whose mask is the area, the picture under it unchanged.
 */

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

const retouch = (page: Page, args: Record<string, unknown>) =>
  call(page, 'retouch', {
    photoId: null,
    strokes: null,
    box: null,
    by: null,
    stepId: null,
    ...args,
  });

/** A white canvas with a red square at the left. */
async function redSquare(page: Page) {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.4, 0.1, 0.2),
  });
}

/** Around the square, with white to meet. */
const AROUND = [0.05, 0.3, 0.2, 0.4];

test('move takes the square to the right and fills where it was', async ({
  page,
}) => {
  await redSquare(page);
  const moved = await retouch(page, {
    kind: 'move',
    box: AROUND,
    by: [0.5, 0],
    put: { fill: 'texture' },
  });
  expect(moved.did).toBe('Content-aware move');
  const [was, now, between] = await colorsAt(page, [
    [0.15, 0.5],
    [0.65, 0.5],
    [0.4, 0.5],
  ]);
  expect(near(was, WHITE, 8), `${was}`).toBe(true);
  expect(near(now, RED, 8), `${now}`).toBe(true);
  expect(near(between, WHITE, 4), `${between}`).toBe(true);
});

test('extend copies it, the original kept', async ({ page }) => {
  await redSquare(page);
  await retouch(page, { kind: 'extend', box: AROUND, by: [0.5, 0] });
  const [kept, copy] = await colorsAt(page, [
    [0.15, 0.5],
    [0.65, 0.5],
  ]);
  expect(near(kept, RED, 8), `${kept}`).toBe(true);
  expect(near(copy, RED, 8), `${copy}`).toBe(true);
});

test('patch covers the square with the white beside it, painted over it', async ({
  page,
}) => {
  await redSquare(page);
  const patched = await retouch(page, {
    kind: 'patch',
    strokes: [{ points: [0.15, 0.45, 0.15, 0.55], size: 30, from: null }],
    by: [0.4, 0],
  });
  expect(patched.did).toBe('Patch');
  const [gone] = await colorsAt(page, [[0.15, 0.5]]);
  expect(near(gone, WHITE, 8), `${gone}`).toBe(true);
});

const selectColor = (page: Page, xy: [number, number]) =>
  call(page, 'select_area', {
    photoId: null,
    kind: 'color',
    how: 'replace',
    xy,
    tolerance: 32,
    contiguous: true,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });

test('the selection filled from around, or moved: its mask the selected pixels', async ({
  page,
}) => {
  await redSquare(page);
  await selectColor(page, [0.15, 0.5]);
  await retouch(page, {
    kind: 'move',
    by: [0.5, 0],
    put: { fill: 'texture' },
  });
  const [was, now] = await colorsAt(page, [
    [0.15, 0.5],
    [0.65, 0.5],
  ]);
  expect(near(was, WHITE, 8), `${was}`).toBe(true);
  expect(near(now, RED, 8), `${now}`).toBe(true);
  // Selected again where it went, and filled.
  await selectColor(page, [0.65, 0.5]);
  await retouch(page, { kind: 'fill' });
  const [gone] = await colorsAt(page, [[0.65, 0.5]]);
  expect(near(gone, WHITE, 8), `${gone}`).toBe(true);
});

test('a thing selected to its edge takes nothing of what was round it along', async ({
  page,
}) => {
  // A red ball on green, and blue to the left.
  const [W, H] = [400, 200];
  const R = 30;
  await start(page);
  await openImage(page, {
    name: 'ball.png',
    mimeType: 'image/png',
    buffer: pixelPng(W, H, (x, y) =>
      Math.hypot(x - 300, y - 100) < R
        ? [220, 30, 30]
        : x < 200
          ? [30, 40, 200]
          : [40, 170, 60],
    ),
  });
  await selectColor(page, [300 / W, 100 / H]);
  const { stepId } = await retouch(page, {
    kind: 'move',
    by: [-200 / W, 0],
    put: { fill: 'texture' },
  });
  // Its edge was found: it keeps its own light.
  const { values } = await call(page, 'get_photo', {
    photoId: null,
    detail: stepId as string,
  });
  expect((values as { match?: number }).match).toBe(0);
  const round = (from: number, to: number) =>
    Array.from({ length: 48 }, (_, i): [number, number] => {
      const r = from + ((to - from) * (i % 4)) / 3;
      const turn = (i / 48) * 2 * Math.PI;
      return [
        (100.5 + r * Math.cos(turn)) / W,
        (100.5 + r * Math.sin(turn)) / H,
      ];
    });
  for (const color of await colorsAt(page, round(R + 1.5, R + 9))) {
    expect(color.slice(0, 3)).toEqual([30, 40, 200]);
  }
  for (const color of await colorsAt(page, round(4, R - 2))) {
    expect(near(color, [220, 30, 30], 1), `${color}`).toBe(true);
  }
  // Nor is a rim of it left where it was.
  for (const [r, g] of await colorsAt(
    page,
    round(R - 6, R + 9).map(([x, y]) => [x + 200 / W, y]),
  )) {
    expect(r).toBeLessThan(70);
    expect(g).toBeGreaterThan(130);
  }
});

test('a thing as soft as its picture has it loses what was behind its rim', async ({
  page,
}) => {
  // A red ball fading into white over 8 px, and dark blue to the left.
  const [W, H, R] = [400, 200, 30];
  const [RED, BLUE] = [
    [200, 30, 30],
    [10, 10, 110],
  ];
  await start(page);
  await openImage(page, {
    name: 'soft.png',
    mimeType: 'image/png',
    buffer: pixelPng(W, H, (x, y) => {
      if (x < 200) return BLUE as [number, number, number];
      const out = (Math.hypot(x - 300, y - 100) - R) / 8 + 0.5;
      const share = Math.min(1, Math.max(0, out));
      return RED.map((v) => Math.round(v + (255 - v) * share)) as [
        number,
        number,
        number,
      ];
    }),
  });
  const mask = {
    kind: 'radial',
    rect: {
      x: (300.5 - R - 4) / W,
      y: (100.5 - R - 4) / H,
      width: (2 * R + 8) / W,
      height: (2 * R + 8) / H,
    },
    feather: (100 * 8) / (R + 4),
  };
  const { stepId } = await addLayer(page, 'layer:patch', {
    mode: 'extend',
    adapt: 'heal',
    match: 0,
    byX: -100,
    byY: 0,
    mask: 'area',
    maskSelection: {
      parts: [{ op: 'add', shape: mask }],
      feather: 0,
      invert: false,
    },
  });
  /** The most green anywhere on it: of red and blue there is 30. */
  const most = async () => {
    const colors = await colorsAt(
      page,
      Array.from({ length: 80 }, (_, i): [number, number] => {
        const r = R - 6 + (i % 10) * 1.4;
        const turn = (i / 80) * 2 * Math.PI;
        return [
          (100.5 + r * Math.cos(turn)) / W,
          (100.5 + r * Math.sin(turn)) / H,
        ];
      }),
    );
    return Math.max(...colors.map(([, green]) => green));
  };
  // As it is, some of its rim is the white it was on.
  const before = await most();
  expect(before).toBeGreaterThan(60);
  await call(page, 'set_values', {
    photoId: null,
    stepId,
    values: { maskDecontaminate: 100 },
    props: null,
  });
  const after = await most();
  expect(after - 30, `${before} → ${after}`).toBeLessThan((before - 30) / 2);
});

test('put down larger and turned, it stays on its pixels under a crop, a quarter turn, a level and a mirror', async ({
  page,
}) => {
  const [W, H] = [600, 400];
  await start(page);
  await openImage(page, {
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: pixelPng(W, H, (x, y) => [
      128 + 90 * Math.sin(x / 23),
      128 + 90 * Math.sin(y / 17),
      128 + 80 * Math.sin((x + y) / 31),
    ]),
  });
  const { stepId } = await retouch(page, {
    kind: 'extend',
    box: [0.1, 0.3, 0.25, 0.4],
    by: [0.4, 0.05],
    put: { width: 140, height: -120, angle: 25, light: 0 },
  });
  const valuesOf = async () => {
    const said = await call(page, 'get_photo', {
      photoId: null,
      detail: stepId as string,
    });
    return said.values as Record<string, number>;
  };
  const put = await valuesOf();
  // Inside of what was put down, across its edge, and beside it.
  const at: [number, number][] = [];
  for (let y = 80; y <= 380; y += 20) {
    for (let x = 240; x <= 540; x += 24)
      at.push([(x + 0.5) / W, (y + 0.5) / H]);
  }
  const before = await colorsAt(page, at);
  /** The same pixels, where the photo's `way` took them. */
  const same = async (
    what: string,
    way: (x: number, y: number) => [number, number],
    most = 3,
  ) => {
    const now = await colorsAt(
      page,
      at.map(([x, y]) => way(x, y)),
    );
    const off = now.filter((color, i) => !near(color, before[i], most));
    // Its own edge may fall between two pixels otherwise.
    expect(off.length, what).toBeLessThanOrEqual(at.length * 0.03);
  };
  await call(page, 'straighten', { photoId: null, by: 'right' });
  await same('a quarter turn', (x, y) => [1 - y, x]);
  await call(page, 'straighten', { photoId: null, by: 'flip-horizontal' });
  await same('and mirrored', (x, y) => [y, x]);
  await call(page, 'straighten', { photoId: null, by: 'flip-horizontal' });
  await call(page, 'straighten', { photoId: null, by: 'left' });
  await same('and back', (x, y) => [x, y], 1);
  // What it was copied from is cut off.
  await addLayer(page, 'layer:crop', {
    area: { x: 0.38, y: 0.1, width: 0.6, height: 0.9 },
    aspect: 'free',
  });
  await same('cropped', (x, y) => [(x - 0.38) / 0.6, (y - 0.1) / 0.9], 1);
  expect(await valuesOf()).toMatchObject({
    turn: put.turn,
    scaleX: put.scaleX,
    scaleY: put.scaleY,
  });
});
