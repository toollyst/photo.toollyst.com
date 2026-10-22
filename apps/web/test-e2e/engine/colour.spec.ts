import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  setValues,
  start,
} from './agent';

/*
 * Color across a set of photos: white balance from a part that should be
 * white or grey, and matching a photo's colors to a reference photo. An
 * agent finds the white with `check` and sets the frame there.
 */

/** Channels within `by` of each other: no tint. */
const neutral = (rgb: number[], by = 3) =>
  Math.max(...rgb) - Math.min(...rgb) <= by;

const light = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test('white balance at the lightest even part check finds makes a tinted grey neutral', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300, '#402820');
  // A bluish grey card: a white under a cool light.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#b4bed7',
    placement: box(0.55, 0.2, 0.35, 0.5),
  });
  const [card] = await colorsAt(page, [[0.72, 0.45]]);
  expect(neutral(card)).toBe(false);

  const checked = await call(page, 'check', { photoId: null }, 'ask');
  const lightest = checked.lightest as {
    area: { x: number; y: number; width: number; height: number };
    color: string;
  };
  expect(lightest.color).toBe('#b4bed7');
  expect(lightest.area.x).toBeGreaterThanOrEqual(0.55);

  const stepId = (
    await addLayer(page, 'layer:balance', {
      area: lightest.area,
    })
  ).stepId as string;
  const [balanced, ground] = await colorsAt(page, [
    [0.72, 0.45],
    [0.2, 0.5],
  ]);
  expect(neutral(balanced)).toBe(true);
  expect(Math.abs(light(balanced) - light(card))).toBeLessThan(6);
  // The cool light is taken off the rest too: the brown gets warmer.
  expect(ground[2]).toBeLessThan(0x20);

  // Half opacity: half way there.
  await setValues(page, stepId, { opacity: 50 });
  const [half] = await colorsAt(page, [[0.72, 0.45]]);
  expect(half[2] - half[0]).toBeGreaterThan(5);
  expect(half[2] - half[0]).toBeLessThan(card[2] - card[0] - 5);
});

test('match color moves a photo toward its reference, follows the reference, and keeps whites', async ({
  page,
}) => {
  await start(page);
  const reference = await newCanvas(page, 300, 200, '#c88250', 'Warm');
  const photo = await newCanvas(page, 300, 200, '#3c64a0', 'Cool');
  // A white background strip, as product photos have.
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#ffffff', placement: box(0, 0, 1, 0.25) },
    null,
    photo,
  );
  const [before] = await colorsAt(page, [[0.5, 0.6]], photo);

  const stepId = (
    await addLayer(page, 'layer:match', { photos: [reference] }, null, photo)
  ).stepId as string;
  const [matched, white] = await colorsAt(
    page,
    [
      [0.5, 0.6],
      [0.5, 0.1],
    ],
    photo,
  );
  // Its blue turned to the reference's orange.
  expect(matched[0]).toBeGreaterThan(before[0] + 80);
  expect(matched[2]).toBeLessThan(before[2] - 60);
  expect(matched[0]).toBeGreaterThan(matched[2]);
  expect(white).toEqual([255, 255, 255]);

  // The reference turns green: the match follows it.
  await addLayer(page, 'layer:fill', { color: '#3caa50' }, null, reference);
  const [green] = await colorsAt(page, [[0.5, 0.6]], photo);
  expect(green[1]).toBeGreaterThan(green[0]);
  expect(green[1]).toBeGreaterThan(green[2]);

  // No color taken, no light taken: as it was.
  await setValues(page, stepId, { color: 0, light: 0 }, null, photo);
  const [kept] = await colorsAt(page, [[0.5, 0.6]], photo);
  kept.forEach((value, c) => {
    expect(Math.abs(value - before[c])).toBeLessThanOrEqual(2);
  });
});

test('match color counts only the parts asked of each photo, and neutralizes a cast', async ({
  page,
}) => {
  await start(page);
  // The reference: orange on the left, green on the right.
  const reference = await newCanvas(page, 300, 200, '#c88250', 'Two halves');
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#3caa50', placement: box(0.5, 0, 0.5, 1) },
    null,
    reference,
  );
  // This photo: blue on the left, grey on the right.
  const photo = await newCanvas(page, 300, 200, '#3c64a0', 'Blue and grey');
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#808080', placement: box(0.5, 0, 0.5, 1) },
    null,
    photo,
  );
  const left = { x: 0, y: 0, width: 0.5, height: 1 };
  const right = { x: 0.5, y: 0, width: 0.5, height: 1 };
  const stepId = (
    await addLayer(
      page,
      'layer:match',
      { photos: [reference], referenceArea: left, area: left, light: 100 },
      null,
      photo,
    )
  ).stepId as string;
  // Only the orange counts, and only the blue: the blue becomes the orange.
  const [blue] = await colorsAt(page, [[0.25, 0.5]], photo);
  [200, 130, 80].forEach((value, c) => {
    expect(Math.abs(blue[c] - value)).toBeLessThanOrEqual(6);
  });
  // Only the green counts: green it is.
  await setValues(page, stepId, { referenceArea: right }, null, photo);
  const [green] = await colorsAt(page, [[0.25, 0.5]], photo);
  [60, 170, 80].forEach((value, c) => {
    expect(Math.abs(green[c] - value)).toBeLessThanOrEqual(6);
  });

  // Neutralize, with no reference: an orange cast turns grey.
  const cast = await newCanvas(page, 200, 200, '#c88250', 'Cast');
  await addLayer(
    page,
    'layer:match',
    { neutralize: true, keepWhites: false },
    null,
    cast,
  );
  const [grey] = await colorsAt(page, [[0.5, 0.5]], cast);
  expect(Math.max(...grey) - Math.min(...grey)).toBeLessThanOrEqual(4);
});
