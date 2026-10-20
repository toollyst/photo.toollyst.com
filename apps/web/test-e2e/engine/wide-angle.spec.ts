import { expect, pixelPng, test } from '../fixtures';
import {
  addLayer,
  box,
  type Color,
  colorsAt,
  near,
  newCanvas,
  openImage,
  setValues,
  start,
} from './agent';

/*
 * Photoshop's Adaptive Wide Angle, as an agent does it: a slanted horizon
 * traced as a level line comes out level, along the row through its middle.
 */

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

/** Whether each color is near the one expected there. */
const alike = (colors: Color[], expected: number[][]) =>
  colors.map((color, i) => near(color, expected[i], 8));

test('a traced horizon comes out level', async ({ page }) => {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  // A horizon from (82, 80) to (318, 120), 8 px thick.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: { ...box(0.2, 0.48, 0.6, 0.04), rotation: 9.46 },
  });
  const ROW: [number, number][] = [
    [0.3, 0.5],
    [0.5, 0.5],
    [0.7, 0.5],
  ];
  expect(alike(await colorsAt(page, ROW), [WHITE, BLACK, WHITE])).toEqual([
    true,
    true,
    true,
  ]);

  const { stepId } = await addLayer(page, 'layer:wide-angle', {
    correction: 'perspective',
    horizontals: [
      {
        points: [0.2, 0.4, 0.8, 0.6],
        size: 1,
        erase: false,
        color: null,
        soft: null,
      },
    ],
  });
  expect(alike(await colorsAt(page, ROW), [BLACK, BLACK, BLACK])).toEqual([
    true,
    true,
    true,
  ]);

  // Undoing a fisheye keeps the middle where it was.
  await setValues(page, stepId as string, {
    correction: 'fisheye',
    horizontals: [],
  });
  expect(alike(await colorsAt(page, [[0.5, 0.5]]), [BLACK])).toEqual([true]);
});

test('full spherical stands a tipped 360° panorama’s traced upright straight', async ({
  page,
}) => {
  await start(page);
  type V = [number, number, number];
  const W = 400;
  const H = 200;
  const rad = Math.PI / 180;
  const tip = 12 * rad;
  // The camera tipped forward: a picture direction to the scene's, and back.
  const untip = ([x, y, z]: V): V => [
    x,
    y * Math.cos(tip) + z * Math.sin(tip),
    -y * Math.sin(tip) + z * Math.cos(tip),
  ];
  const tipped = ([x, y, z]: V): V => [
    x,
    y * Math.cos(tip) - z * Math.sin(tip),
    y * Math.sin(tip) + z * Math.cos(tip),
  ];
  const at = (lon: number, lat: number): V => [
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad),
    Math.cos(lat * rad) * Math.cos(lon * rad),
  ];
  const place = ([x, y, z]: V) => [
    (Math.atan2(x, z) + Math.PI) / (2 * Math.PI),
    (Math.PI / 2 - Math.asin(y)) / Math.PI,
  ];
  // A black pole at longitude 30°, in the tipped picture.
  const photo = await openImage(page, {
    name: 'pano.png',
    mimeType: 'image/png',
    buffer: pixelPng(W, H, (x, y) => {
      const lon = ((x + 0.5) / W) * 360 - 180;
      const lat = 90 - ((y + 0.5) / H) * 180;
      const [sx, , sz] = untip(at(lon, lat));
      const away = Math.abs(Math.atan2(sx, sz) / rad - 30);
      return away < 3 ? [0, 0, 0] : [255, 255, 255];
    }),
  });
  // Up and down the pole the column through it misses it.
  const column = (30 + 180) / 360;
  const POLE: [number, number][] = [
    [column, (90 - 50) / 180],
    [column, 0.5],
    [column, (90 + 50) / 180],
  ];
  const before = await colorsAt(page, POLE, photo);
  expect(alike(before, [BLACK, BLACK, BLACK])).not.toEqual([true, true, true]);

  await addLayer(
    page,
    'layer:wide-angle',
    {
      correction: 'spherical',
      // The pole and a wall's edge round the back.
      verticals: [30, -100].map((lon) => ({
        points: [-60, -20, 20, 60].flatMap((lat) =>
          place(tipped(at(lon, lat))),
        ),
        size: 1,
        erase: false,
        color: null,
        soft: null,
      })),
    },
    null,
    photo,
  );
  expect(
    alike(await colorsAt(page, POLE, photo), [BLACK, BLACK, BLACK]),
  ).toEqual([true, true, true]);
});
