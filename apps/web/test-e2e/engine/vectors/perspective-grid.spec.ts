import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  near,
  newCanvas,
  type Point,
  photoOf,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Illustrator's perspective grid: a two-point grid set, and a shape, a
 * picture and text put on its right wall, each drawn in perspective (its
 * far side shorter) and still what it was; released, flat again.
 */

const WIDTH = 400;
const HEIGHT = 300;
const GRID = {
  points: 2,
  left: { x: -300, y: 100 },
  right: { x: 500, y: 100 },
  origin: { x: 100, y: 250 },
  cell: 20,
};
const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

/** A point of the right wall (cells) on the canvas, 0–1: the grid's own map. */
function onWall(u: number, v: number): Point {
  const { origin: o, right: r, cell } = GRID;
  const s = cell / Math.hypot(r.x - o.x, r.y - o.y);
  const w = s * u + 1;
  return [
    (s * u * r.x + o.x) / w / WIDTH,
    (s * u * r.y - cell * v + o.y) / w / HEIGHT,
  ];
}

/** Canvas pixels as 0–1. */
const at = (x: number, y: number): Point => [x / WIDTH, y / HEIGHT];

/** The wall's box (2, 1)–(8, 5) is 134–209 across; its far side is shorter. */
const INSIDE = [at(140, 210), at(203, 190), at(140, 150), at(203, 142)];
/** In the box around it, but off the wall's box: under the far side, over the near one. */
const OUTSIDE = [at(203, 203), at(140, 139)];
const PLACE = { on: 'right', x: 2, y: 1, width: 6, height: 4, depth: null };

const reshape = (page: Page, ids: string[], plane: unknown) =>
  call(page, 'reshape', {
    photoId: null,
    ids,
    flip: null,
    skew: null,
    corners: null,
    warp: null,
    plane,
  });

async function grid(page: Page) {
  await call(page, 'guides', {
    photoId: null,
    action: 'perspective',
    guides: null,
    layout: null,
    ids: null,
    grid: null,
    settings: null,
    perspective: GRID,
  });
}

async function expectOnWall(page: Page, color: readonly number[]) {
  const inside = await colorsAt(page, INSIDE);
  for (const each of inside) expect(near(each, color, 12)).toBe(true);
  const outside = await colorsAt(page, OUTSIDE);
  for (const each of outside) expect(near(each, WHITE, 12)).toBe(true);
}

test('a shape on the wall is drawn in perspective, one undo, and flat again when released', async ({
  page,
}) => {
  await start(page);
  const canvas = await newCanvas(page, WIDTH, HEIGHT, '#ffffff');
  await grid(page);
  const kept = (await photoOf(page, canvas)) as { layout?: unknown };
  expect(textOf(kept.layout)).toContain('"perspective"');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.7, 0.05, 0.2, 0.2),
  });
  const id = stepId as string;
  const done = await reshape(page, [id], PLACE);
  expect(done.did).toBe('Attach to perspective');
  await expectOnWall(page, RED);

  await undo(page);
  const [back] = await colorsAt(page, [onWall(5, 3)]);
  expect(near(back, WHITE, 12)).toBe(true);
  await undo(page, null, true);

  await reshape(page, [id], { ...PLACE, on: 'off' });
  // Flat in the box around where it was: under the far side is red too.
  const [under] = await colorsAt(page, [OUTSIDE[0]]);
  expect(near(under, RED, 12)).toBe(true);
});

test('a picture and text go on the wall the same way', async ({ page }) => {
  await start(page);
  const red = await newCanvas(page, 120, 80, '#ff0000', 'red');
  await newCanvas(page, WIDTH, HEIGHT, '#ffffff');
  await grid(page);
  const picture = (
    await addLayer(page, 'layer:image', {
      photos: [red],
      fit: 'stretch',
      placement: box(0.1, 0.1, 0.2, 0.2),
    })
  ).stepId as string;
  await reshape(page, [picture], PLACE);
  await expectOnWall(page, RED);
  await call(page, 'remove', { photoId: null, id: picture });

  const text = (
    await addLayer(page, 'layer:text', {
      text: 'WALL',
      color: '#ff0000',
      background: '#ff0000',
      position: 'free',
      placement: box(0.1, 0.1, 0.3, 0.1),
    })
  ).stepId as string;
  await reshape(page, [text], { ...PLACE, width: null });
  const [left, before] = await colorsAt(page, [onWall(2.4, 3), onWall(1.6, 3)]);
  expect(near(left, RED, 12)).toBe(true);
  expect(near(before, WHITE, 12)).toBe(true);
});
