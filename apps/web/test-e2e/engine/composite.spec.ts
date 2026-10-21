import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  colorsAt,
  newCanvas,
  type Point,
  setValues,
  start,
} from './agent';

/*
 * A cut-out made to sit in a new background, as an agent does it: on the
 * cut-out's layer, Match grain makes it as grainy as the background under
 * it, Match focus as blurred, Light wrap spills the background's light
 * over its edge, and Cast shadow lays its silhouette on the ground. No
 * model.
 */

/** The spread of the red of `points`: how grainy they are. */
async function spread(page: Parameters<typeof colorsAt>[0], points: Point[]) {
  const reds = (await colorsAt(page, points)).map(([red]) => red);
  const mean = reds.reduce((sum, red) => sum + red, 0) / reds.length;
  return Math.sqrt(
    reds.reduce((sum, red) => sum + (red - mean) ** 2, 0) / reds.length,
  );
}

test('match grain makes a clean box on a layer as grainy as the photo under it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#808080');
  await addLayer(page, 'layer:grain', { amount: 100, size: 1, seed: 3 });
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#606060',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  // A grid of points in the box, and as many on the photo round it.
  const grid = (x0: number, y0: number): Point[] =>
    Array.from({ length: 100 }, (_, i) => [
      x0 + (i % 10) * 0.01 + 0.0013,
      y0 + Math.floor(i / 10) * 0.01 + 0.0013,
    ]);
  const inBox = grid(0.4, 0.4);
  const outside = grid(0.03, 0.03);
  const grainy = await spread(page, outside);
  expect(grainy).toBeGreaterThan(4);
  expect(await spread(page, inBox)).toBeLessThan(1);

  const { stepId } = await addLayer(
    page,
    'layer:match-grain',
    null,
    layerId as string,
  );
  const matched = await spread(page, inBox);
  expect(matched).toBeGreaterThan(grainy * 0.6);
  expect(matched).toBeLessThan(grainy * 1.5);
  // Its color stays its own, on the whole.
  const reds = (await colorsAt(page, inBox)).map(([red]) => red);
  const mean = reds.reduce((sum, red) => sum + red, 0) / reds.length;
  expect(Math.abs(mean - 0x60)).toBeLessThan(8);

  await setValues(page, stepId as string, { amount: 0 });
  expect(await spread(page, inBox)).toBeLessThan(1);
});

test('match focus blurs a sharp box on a layer as much as the blurred photo under it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // Black bars on the photo round where the box goes, blurred.
  for (const x of [0.2, 0.75]) {
    await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill: '#000000',
      placement: box(x, 0, 0.05, 1),
    });
  }
  await addLayer(page, 'layer:blur', { radius: 1 });
  // A sharp gray box with a black bar in it, from 180 to 220 px across.
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#c0c0c0',
    placement: box(0.35, 0.35, 0.3, 0.3),
  });
  await addLayer(
    page,
    'layer:shape',
    { shape: 'rect', fill: '#000000', placement: box(0.45, 0.35, 0.1, 0.3) },
    layerId as string,
  );
  // 5 px either side of the bar's left edge, and a blurred bar's edge.
  const POINTS: Point[] = [
    [175.5 / 400, 0.5],
    [184.5 / 400, 0.5],
    [80.5 / 400, 0.5],
  ];
  const [before, black, bar] = await colorsAt(page, POINTS);
  expect(before[0]).toBeGreaterThan(185);
  expect(black[0]).toBeLessThan(5);

  const { stepId } = await addLayer(
    page,
    'layer:match-focus',
    null,
    layerId as string,
  );
  const [gray, dark, under] = await colorsAt(page, POINTS);
  expect(gray[0], `${gray}`).toBeLessThan(180);
  expect(dark[0], `${dark}`).toBeGreaterThan(12);
  // The photo under it as it was.
  expect(Math.abs(under[0] - bar[0])).toBeLessThan(3);

  await setValues(page, stepId as string, { amount: 0 });
  const [again] = await colorsAt(page, POINTS);
  expect(again[0]).toBeGreaterThan(185);
});

test('light wrap spills a white background’s light over a black box’s edge', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  // Just inside the box's left edge (100 px), 6 px in, and its middle.
  const POINTS: Point[] = [
    [101 / 400, 0.5],
    [106 / 400, 0.5],
    [0.5, 0.5],
  ];
  const before = await colorsAt(page, POINTS);
  expect(before.every(([red]) => red < 10)).toBe(true);
  await addLayer(
    page,
    'layer:light-wrap',
    { amount: 100, width: 2, softness: 2 },
    layerId as string,
  );
  const [edge, inside, middle] = await colorsAt(page, POINTS);
  expect(edge[0]).toBeGreaterThan(120);
  expect(inside[0]).toBeLessThan(edge[0]);
  expect(inside[0]).toBeGreaterThan(5);
  expect(middle[0]).toBeLessThan(5);
  // The white round the box as it was.
  const [[red, green, blue]] = await colorsAt(page, [[0.1, 0.5]]);
  expect(Math.min(red, green, blue)).toBeGreaterThan(250);
});

test('a cast shadow lies on the ground from the foot of what is on the layer', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');
  // A red post from 160 to 200 px across, 80 to 280 down.
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.4, 0.2, 0.1, 0.5),
  });
  const { stepId } = await addLayer(
    page,
    'layer:cast-shadow',
    { angle: 45, length: 50, darkness: 80, fade: 0, softness: 0.5 },
    layerId as string,
  );
  // 100 px up the post lands 35 px right and up of the foot: x 195–235 at y 245.
  const [shade, away, below, post] = await colorsAt(page, [
    [215 / 400, 245 / 400],
    [100 / 400, 245 / 400],
    [180 / 400, 300 / 400],
    [180 / 400, 200 / 400],
  ]);
  expect(shade[0], `${shade}`).toBeLessThan(100);
  expect(Math.min(...away)).toBeGreaterThan(250);
  expect(Math.min(...below)).toBeGreaterThan(250);
  expect(post[0] > 230 && post[1] < 20, `${post}`).toBe(true);

  // Toward the viewer instead: below the foot.
  await setValues(page, stepId as string, { angle: -90, length: 20 });
  const [now] = await colorsAt(page, [[180 / 400, 300 / 400]]);
  expect(now[0], `${now}`).toBeLessThan(100);
});

test('harmonize gives what is on a layer the background’s colors', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#e68c28');
  const { layerId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#808080',
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  const { stepId } = await addLayer(
    page,
    'layer:harmonize',
    { strength: 100 },
    layerId as string,
  );
  const [middle, around] = await colorsAt(page, [
    [0.5, 0.5],
    [0.1, 0.5],
  ]);
  // Orange now, as the background; the background as it was.
  expect(middle[0], `${middle}`).toBeGreaterThan(middle[2] + 60);
  expect(around[0] > 225 && around[2] < 50, `${around}`).toBe(true);

  await setValues(page, stepId as string, { strength: 0 });
  const [gray] = await colorsAt(page, [[0.5, 0.5]]);
  expect(Math.max(...gray) - Math.min(...gray)).toBeLessThanOrEqual(2);
});
