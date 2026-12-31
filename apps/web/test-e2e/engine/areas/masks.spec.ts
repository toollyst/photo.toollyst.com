import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  photo,
  solidPhoto,
  stubCutoutModel,
  test,
} from '../../fixtures';
import {
  addLayer,
  colorsAt,
  near,
  openImage,
  photoOf,
  setValues,
  start,
  textOf,
  undo,
} from '../agent';

/*
 * Masks on a layer: a frame, an ellipse, a gradient, brush strokes, and
 * the subject or background a model finds. Ported from masks.spec.ts,
 * without its screens: the values are set as an agent sets them, and the
 * checks read the exported file.
 */

type XY = [number, number];

const PHOTO: [number, number, number] = [220, 120, 60];
const FILL: [number, number, number] = [29, 78, 216];

/** A color fill over an orange photo; the fill's step id. */
async function fill(page: Page) {
  await start(page);
  await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  return (await addLayer(page, 'layer:fill')).stepId as string;
}

const stroke = (points: number[], erase = false) => ({
  points,
  size: 8,
  erase,
  color: null,
  soft: null,
});

test('a rectangle mask shows a layer only inside its frame, or outside when inverted', async ({
  page,
}) => {
  const step = await fill(page);
  await setValues(page, step, { mask: 'rect', maskFeather: 0 });
  expect(textOf(await photoOf(page))).toContain('#1d4ed8 · rectangle mask');
  // The frame starts in the middle half of the photo.
  expect((await photoOf(page, null, step)).values).toMatchObject({
    maskArea: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
  });

  const points: [number, number][] = [
    [0.5, 0.5],
    [0.1, 0.1],
  ];
  let [inside, outside] = await colorsAt(page, points);
  expect(near(inside, FILL)).toBe(true);
  expect(near(outside, PHOTO)).toBe(true);

  await setValues(page, step, { maskInvert: true });
  [inside, outside] = await colorsAt(page, points);
  expect(near(inside, PHOTO)).toBe(true);
  expect(near(outside, FILL)).toBe(true);
});

test('a mask and opacity together: half strength inside, untouched outside', async ({
  page,
}) => {
  const step = await fill(page);
  await setValues(page, step, {
    mask: 'ellipse',
    maskFeather: 0,
    opacity: 50,
  });
  const [inside, outside] = await colorsAt(page, [
    [0.5, 0.5],
    [0.02, 0.02],
  ]);
  const half = PHOTO.map((value, i) => (value + FILL[i]) / 2);
  expect(near(inside, half)).toBe(true);
  expect(near(outside, PHOTO)).toBe(true);
});

test('a linear gradient mask fades a layer out between its two points', async ({
  page,
}) => {
  const step = await fill(page);
  await setValues(page, step, { mask: 'linear' });
  expect((await photoOf(page, null, step)).values).toMatchObject({
    maskLine: { x1: 0.5, y1: 0, x2: 0.5, y2: 0.5 },
  });
  const [top, middle, bottom] = await colorsAt(page, [
    [0.5, 0.01],
    [0.5, 0.25],
    [0.5, 0.8],
  ]);
  expect(near(top, FILL, 8)).toBe(true);
  expect(near(bottom, PHOTO)).toBe(true);
  // Halfway between the points, about half of each.
  middle.forEach((value, i) => {
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(20);
  });

  // Swap the ends: now the bottom of the gradient is full.
  await setValues(page, step, {
    maskLine: { x1: 0.5, y1: 1, x2: 0.5, y2: 0.5 },
  });
  const [newTop, newBottom] = await colorsAt(page, [
    [0.5, 0.2],
    [0.5, 0.99],
  ]);
  expect(near(newTop, PHOTO)).toBe(true);
  expect(near(newBottom, FILL, 8)).toBe(true);
});

test('a layer with its own area keeps it, and gets no mask', async ({
  page,
}) => {
  await start(page);
  // Blur and pixelate have their own frame (scope, area, shape), not a mask.
  const blur = (await callTool(page, 'help', { topic: 'layer:blur' }, 'ask'))
    .text;
  expect(blur).toMatch(/^ {2}area\b/m);
  expect(blur).not.toMatch(/^ {2}mask\b/m);
  const fillHelp = (
    await callTool(page, 'help', { topic: 'layer:fill' }, 'ask')
  ).text;
  expect(fillHelp).toMatch(/\bmask\b/);

  // Blurred inside an ellipse over the middle: next to the stripe, inside
  // it, the white bleeds into the orange; at the corner, outside it, the
  // stripe stays sharp.
  await openImage(page, photo('crowd.png', 320, 200));
  await addLayer(page, 'layer:blur', {
    scope: 'inside',
    shape: 'ellipse',
    area: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
  });
  const [edge, corner] = await colorsAt(page, [
    [118 / 320, 0.5],
    [0.05, 0.05],
  ]);
  expect(edge[1]).toBeGreaterThan(PHOTO[1] + 10);
  expect(near(corner, [255, 255, 255], 6)).toBe(true);
});

test('a brush mask is painted and erased, one undo per stroke', async ({
  page,
}) => {
  const step = await fill(page);
  await setValues(page, step, { mask: 'brush', maskFeather: 0 });
  const points: [number, number][] = [
    [0.5, 0.5],
    [0.1, 0.1],
  ];
  // Nothing painted: the fill shows nowhere.
  expect(near((await colorsAt(page, points))[0], PHOTO)).toBe(true);

  const painted = stroke([0.2, 0.5, 0.5, 0.5, 0.8, 0.5]);
  await setValues(page, step, { maskStrokes: [painted] });
  expect((await photoOf(page, null, step)).values).toMatchObject({
    maskStrokes: [expect.objectContaining({ size: 8 })],
  });
  let [onStroke, away] = await colorsAt(page, points);
  expect(near(onStroke, FILL)).toBe(true);
  expect(near(away, PHOTO)).toBe(true);

  // Each call an agent makes is its own undo, however close together.
  await setValues(page, step, {
    maskStrokes: [painted, stroke([0.4, 0.5, 0.6, 0.5], true)],
  });
  [onStroke] = await colorsAt(page, points);
  expect(near(onStroke, PHOTO)).toBe(true);

  // One undo takes back only the erase stroke.
  await undo(page);
  [onStroke] = await colorsAt(page, points);
  expect(near(onStroke, FILL)).toBe(true);

  await setValues(page, step, { maskStrokes: [] });
  expect(near((await colorsAt(page, points))[0], PHOTO)).toBe(true);
});

test('a wide soft stroke fades as its whole blur does, laid on what a mask has or taken from it', async ({
  page,
}) => {
  await start(page);
  await openImage(page, solidPhoto('photo.png', 3000, 2000, [255, 255, 255]));
  const step = (await addLayer(page, 'layer:fill', { color: '#000000' }))
    .stepId as string;
  const way = [0.2, 0.3, 0.5, 0.6, 0.8, 0.3];
  // Blurred by 50 and by 9 pixels: across the first, and its end; across the second.
  const strokes = [
    { ...stroke(way), size: 20, soft: 50 },
    { ...stroke([0.1, 0.5, 0.9, 0.5], true), size: 6, soft: 30 },
  ];
  const points = [
    ...Array.from({ length: 50 }, (_, i): XY => [0.35, i / 50]),
    ...Array.from({ length: 30 }, (_, i): XY => [0.08 + i / 300, 0.3]),
    ...Array.from({ length: 50 }, (_, i): XY => [0.5, 0.44 + i / 400]),
  ];
  await setValues(page, step, {
    mask: 'brush',
    maskFeather: 0,
    maskStrokes: strokes,
  });
  const whole = await colorsAt(page, points);
  await setValues(page, step, {
    mask: 'area',
    maskSelection: {
      parts: [{ op: 'add', shape: { kind: 'paint', over: true, strokes } }],
      feather: 0,
      invert: false,
    },
  });
  const now = await colorsAt(page, points);
  // Some of all: it is there, it isn't, and it fades.
  const levels = whole.map(([red]) => red);
  expect(Math.min(...levels)).toBe(0);
  expect(Math.max(...levels)).toBe(255);
  expect(levels.filter((red) => red > 20 && red < 235).length).toBeGreaterThan(
    15,
  );
  const off = now.map(([red], i) => Math.abs(red - levels[i]));
  expect(Math.max(...off), `${off}`).toBeLessThanOrEqual(6);
  expect(off.filter((by) => by <= 2).length).toBeGreaterThan(off.length * 0.9);
});

test('a subject or background mask finds the subject with the model', async ({
  page,
}) => {
  // The stand-in model calls the left half of the photo the subject.
  await stubCutoutModel(page, { delay: 800 });
  const step = await fill(page);
  await setValues(page, step, { mask: 'subject', maskFeather: 0 });
  expect(textOf(await photoOf(page))).toContain('#1d4ed8 · subject mask');
  const points: [number, number][] = [
    [0.1, 0.5],
    [0.9, 0.5],
  ];
  let [left, right] = await colorsAt(page, points);
  expect(near(left, FILL)).toBe(true);
  expect(near(right, PHOTO)).toBe(true);

  await setValues(page, step, { mask: 'background' });
  [left, right] = await colorsAt(page, points);
  expect(near(left, PHOTO)).toBe(true);
  expect(near(right, FILL)).toBe(true);
});
