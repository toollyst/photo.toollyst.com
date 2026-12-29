import type { Page } from '@playwright/test';

import { expect, photo, solidPhoto, test } from '../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  near,
  openImage,
  type Point,
  photoOf,
  setValues,
  start,
  textOf,
  undo,
} from './agent';

/*
 * Things placed on a photo: text placed anywhere or in a fixed spot, and a
 * logo from another open photo. Ported from text-placement.spec.ts and
 * overlay.spec.ts, without their screens: the box is set as an agent sets
 * it, and the checks read the exported file.
 */

const PHOTO: [number, number, number] = [220, 120, 60];
const BLUE: [number, number, number] = [20, 80, 220];

/** Whether any point down the middle, between `from` and `to`, is BLUE. */
async function blueBetween(page: Page, from: number, to: number) {
  const points: Point[] = [];
  for (let y = from; y <= to; y += 0.01) points.push([0.5, y]);
  return (await colorsAt(page, points)).some((color) => near(color, BLUE, 4));
}

test('text placed anywhere draws in its box, with a box behind it, and moves with it', async ({
  page,
}) => {
  await start(page);
  await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  const { stepId } = await addLayer(page, 'layer:text', {
    shadow: true,
    position: 'free',
    placement: box(0.2, 0.6, 0.6, 0.25),
    background: '#1450dc',
  });
  // A box behind the text shows where the text sits.
  expect(await blueBetween(page, 0.6, 0.85)).toBe(true);
  expect(await blueBetween(page, 0.1, 0.35)).toBe(false);
  expect(near((await colorsAt(page, [[0.05, 0.05]]))[0], PHOTO)).toBe(true);

  // 20% up: the text goes with its box.
  await setValues(page, stepId as string, {
    placement: box(0.2, 0.4, 0.6, 0.25),
  });
  expect(await blueBetween(page, 0.4, 0.65)).toBe(true);
  expect(await blueBetween(page, 0.7, 0.85)).toBe(false);
});

test('text in a fixed spot placed by hand goes back to its spot in one undo', async ({
  page,
}) => {
  await start(page);
  await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  const { stepId } = await addLayer(page, 'layer:text', {
    shadow: true,
    position: 'top-left',
    background: '#1450dc',
  });
  // In its spot: the top left.
  expect(await blueBetween(page, 0.6, 0.95)).toBe(false);
  await setValues(page, stepId as string, {
    position: 'free',
    placement: box(0.3, 0.6, 0.4, 0.2),
  });
  expect(await blueBetween(page, 0.6, 0.8)).toBe(true);
  await undo(page);
  expect((await photoOf(page, null, stepId as string)).values).toMatchObject({
    position: 'top-left',
  });
  expect(await blueBetween(page, 0.6, 0.95)).toBe(false);
});

test('a logo lands in the corner of the photo it is put on, in its own shape', async ({
  page,
}) => {
  const LOGO: [number, number, number] = [20, 90, 220];
  await start(page);
  // The photo first, then its logo.
  const main = await openImage(page, photo('photo.png', 320, 200));
  const logo = await openImage(page, solidPhoto('logo.png', 40, 40, LOGO));
  // In the bottom right, where a logo usually goes.
  const { stepId } = await addLayer(
    page,
    'layer:image',
    { placement: box(0.72, 0.74, 0.22, 0.2) },
    null,
    main,
  );
  expect(textOf(await photoOf(page, main))).toContain('Placed image');
  // Only the other photo is its logo.
  expect((await photoOf(page, main, stepId as string)).values).toMatchObject({
    photos: [logo],
  });

  // The box's middle is the logo; the far side is still the photo. A
  // square logo in a 22% × 20% box: a square, 40 px on each side, in its
  // middle, so the box's left end is the photo.
  const [middle, far, boxEnd] = await colorsAt(
    page,
    [
      [0.83, 0.84],
      [0.1, 0.84],
      [0.734, 0.84],
    ],
    main,
  );
  expect(middle).toEqual(LOGO);
  expect(far).toEqual(PHOTO);
  expect(near(boxEnd, LOGO, 20)).toBe(false);

  // In the middle, turned a quarter: still the logo there.
  await setValues(
    page,
    stepId as string,
    { placement: { ...box(0.4375, 0.4, 0.125, 0.2), rotation: 90 } },
    null,
    main,
  );
  const [center, corner] = await colorsAt(
    page,
    [
      [0.5, 0.5],
      [0.83, 0.84],
    ],
    main,
  );
  expect(center).toEqual(LOGO);
  expect(near(corner, LOGO, 20)).toBe(false);
});

test('a picture’s corners are rounded, filling its box or whole in it', async ({
  page,
}) => {
  await start(page);
  const logo = await openImage(page, solidPhoto('logo.png', 200, 200, BLUE));
  await openImage(page, solidPhoto('photo.png', 400, 400, PHOTO));
  const { stepId } = await addLayer(page, 'layer:image', {
    photos: [logo],
    placement: box(0.25, 0.25, 0.5, 0.5),
    fit: 'cover',
    radius: 50,
  });
  // A circle: its corners are the photo's, its sides and middle the picture's.
  const at: Point[] = [
    [0.27, 0.27],
    [0.73, 0.73],
    [0.5, 0.26],
    [0.26, 0.5],
    [0.5, 0.5],
  ];
  const isRound = async () => {
    const colors = await colorsAt(page, at);
    expect(near(colors[0], PHOTO)).toBe(true);
    expect(near(colors[1], PHOTO)).toBe(true);
    for (const color of colors.slice(2)) expect(near(color, BLUE)).toBe(true);
  };
  await isRound();
  // Whole in a wider box, it is the picture that is round, not the box.
  await setValues(page, stepId as string, {
    fit: 'contain',
    placement: box(0.05, 0.25, 0.9, 0.5),
  });
  await isRound();
  await setValues(page, stepId as string, { radius: 0 });
  expect(near((await colorsAt(page, [[0.27, 0.27]]))[0], BLUE)).toBe(true);
});
