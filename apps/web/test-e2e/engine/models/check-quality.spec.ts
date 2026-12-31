import { pixelPng } from '@photo/test-assets';

import { expect, test } from '../../fixtures';
import { addLayer, call, openImage, setValues, start } from '../agent';

/*
 * check looks as a retoucher does zoomed in: an edge whose color is not
 * between its two sides (a halo), texture lost with the color kept
 * (flattened) and a change that stops softly in an even part of the photo
 * (a seam), each with the part of the picture to look at closer.
 */

type Finding = {
  issue: string;
  area?: { x: number; y: number; width: number; height: number };
};

const findings = async (page: Parameters<typeof start>[0]) =>
  ((await call(page, 'check', { photoId: null }, 'ask')).findings ??
    []) as Finding[];

test('a sharpening rim along an edge the photo had is a halo; a light touch is not', async ({
  page,
}) => {
  await start(page);
  await openImage(page, {
    name: 'edge.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 300, (_x, y) =>
      y < 150 ? [200, 200, 205] : [70, 60, 55],
    ),
  });
  const sharpen = await addLayer(page, 'layer:sharpen', {
    amount: 40,
    radius: 1,
  });
  expect((await findings(page)).some((f) => f.issue === 'halo')).toBe(false);
  await setValues(page, sharpen.stepId as string, null, {
    'layer.amount': 300,
    'layer.radius': 3,
    'layer.threshold': 0,
  });
  const halo = (await findings(page)).find((f) => f.issue === 'halo');
  if (!halo?.area) throw new Error('no halo finding');
  // Along the whole edge, at its middle.
  expect(halo.area.width).toBeGreaterThan(0.8);
  expect(halo.area.y).toBeLessThan(0.5);
  expect(halo.area.y + halo.area.height).toBeGreaterThan(0.5);
});

test('texture blurred away on one side is flattened there, with its area', async ({
  page,
}) => {
  await start(page);
  // A fine grain over an even color, as skin or a wall has.
  await openImage(page, {
    name: 'grain.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 300, (x, y) => {
      const v = ((x * 73856093) ^ (y * 19349663)) % 41;
      return [180 + v - 20, 140 + v - 20, 120 + v - 20];
    }),
  });
  await addLayer(page, 'layer:blur', {
    radius: 2,
    scope: 'inside',
    area: { x: 0.5, y: 0, width: 0.5, height: 1 },
  });
  const flat = (await findings(page)).find((f) => f.issue === 'flattened');
  if (!flat?.area) throw new Error('no flattened finding');
  expect(flat.area.x).toBeGreaterThanOrEqual(0.4);
  expect(flat.area.x + flat.area.width).toBeGreaterThan(0.95);
});

test('a new color fading out across an even sky is a seam; ending at the horizon it is not', async ({
  page,
}) => {
  await start(page);
  // A pale even sky over a dark sea from row 200.
  await openImage(page, {
    name: 'sea.png',
    mimeType: 'image/png',
    buffer: pixelPng(400, 300, (_x, y) =>
      y < 200 ? [200, 204, 210] : [60, 70, 80],
    ),
  });
  // A purple sky that fades out well above the horizon.
  const sky = await addLayer(page, 'layer:fill', {
    color: '#4a2a70',
    mask: 'linear',
    maskLine: { x1: 0.5, y1: 0.3, x2: 0.5, y2: 0.5 },
  });
  const seam = (await findings(page)).find((f) => f.issue === 'seam');
  if (!seam?.area) throw new Error('no seam finding');
  expect(seam.area.width).toBeGreaterThan(0.8);
  expect(seam.area.y).toBeLessThan(0.4);
  expect(seam.area.y + seam.area.height).toBeGreaterThan(0.4);
  // Brought down to fade out at the horizon, where the photo has its edge.
  await setValues(page, sky.stepId as string, null, {
    'layer.maskLine': { x1: 0.5, y1: 0.64, x2: 0.5, y2: 0.67 },
  });
  expect((await findings(page)).some((f) => f.issue === 'seam')).toBe(false);
});
