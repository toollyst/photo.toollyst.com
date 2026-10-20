import { expect, test } from '../fixtures';
import { addLayer, box, colorsAt, newCanvas, setValues, start } from './agent';

/*
 * Photoshop's adjustment layers, each put on as a layer an agent (and
 * later a person) adds: posterize, threshold, gradient map, color
 * balance, photo filter, channel mixer, black & white, selective color.
 * The pixel math is checked in the engine's Vitest; here each one runs in
 * the worker over a photo and changes only what it should.
 */

/** A canvas with a dark, a mid and a bright red patch, and a blue one. */
async function patches(page: Parameters<typeof start>[0]) {
  await start(page);
  await newCanvas(page, 400, 100, '#808080');
  const patch = (x: number, fill: string) =>
    addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      placement: box(x, 0, 0.25, 1),
    });
  await patch(0, '#202020');
  await patch(0.25, '#c83232');
  await patch(0.5, '#e0e0e0');
  await patch(0.75, '#3040c0');
}

const at = [
  [0.12, 0.5],
  [0.37, 0.5],
  [0.62, 0.5],
  [0.87, 0.5],
] as [number, number][];

test('posterize and threshold leave only their levels', async ({ page }) => {
  await patches(page);
  const { stepId } = (await addLayer(page, 'layer:threshold', {
    level: 128,
  })) as { stepId: string };
  const [dark, red, light, blue] = await colorsAt(page, at);
  expect(dark).toEqual([0, 0, 0]);
  expect(red).toEqual([0, 0, 0]);
  expect(light).toEqual([255, 255, 255]);
  expect(blue).toEqual([0, 0, 0]);
  await setValues(page, stepId, { level: 60 });
  const [, redAgain] = await colorsAt(page, at);
  expect(redAgain).toEqual([255, 255, 255]);

  await setValues(page, stepId, { opacity: 0 });
  await addLayer(page, 'layer:posterize', { levels: 2 });
  const [, posterRed, , posterBlue] = await colorsAt(page, at);
  expect(posterRed).toEqual([255, 0, 0]);
  expect(posterBlue).toEqual([0, 0, 255]);
});

test('a gradient map colors by brightness', async ({ page }) => {
  await patches(page);
  await addLayer(page, 'layer:gradient-map', {
    from: '#200040',
    to: '#ffe080',
  });
  const [dark, , light] = await colorsAt(page, at);
  // Dark takes the shadows color, light nearly the highlights color.
  expect(dark[2]).toBeGreaterThan(dark[1]);
  expect(light[0]).toBeGreaterThan(light[2]);
});

test('a gradient map of noise colors by brightness from random colors in its ranges', async ({
  page,
}) => {
  await patches(page);
  const { stepId } = (await addLayer(page, 'layer:gradient-map', {
    gradientType: 'noise',
    roughness: 100,
    // Green only.
    low1: 0,
    high1: 0,
    low2: 30,
    high2: 100,
    low3: 0,
    high3: 0,
  })) as { stepId: string };
  const mapped = await colorsAt(page, at);
  for (const [r, g, b] of mapped) {
    expect(r).toBeLessThanOrEqual(2);
    expect(b).toBeLessThanOrEqual(2);
    expect(g).toBeGreaterThan(70);
  }
  await setValues(page, stepId, { seed: 2 });
  expect(await colorsAt(page, at)).not.toEqual(mapped);
});

test('color balance, photo filter and selective color shift color where asked', async ({
  page,
}) => {
  await patches(page);
  const before = await colorsAt(page, at);
  const balance = (await addLayer(page, 'layer:color-balance', {
    midtonesBlue: 60,
  })) as { stepId: string };
  const [, red, light] = await colorsAt(page, at);
  // Mid tones go bluer; the light patch is a highlight and stays.
  expect(red[2]).toBeGreaterThan(before[1][2] + 10);
  expect(light).toEqual(before[2]);
  await setValues(page, balance.stepId, { opacity: 0 });

  const filter = (await addLayer(page, 'layer:photo-filter', {
    filter: 'warming-85',
    density: 60,
  })) as { stepId: string };
  const [, , warm] = await colorsAt(page, at);
  expect(warm[0]).toBeGreaterThan(warm[2] + 20);
  await setValues(page, filter.stepId, { opacity: 0 });

  await addLayer(page, 'layer:selective-color', {
    method: 'absolute',
    redsCyan: 100,
  });
  const [, lessRed, , sameBlue] = await colorsAt(page, at);
  expect(lessRed[0]).toBeLessThan(before[1][0] - 60);
  expect(sameBlue).toEqual(before[3]);
});

test('channel mixer and black & white rebuild the channels', async ({
  page,
}) => {
  await patches(page);
  const mixer = (await addLayer(page, 'layer:channel-mixer', {
    redRed: 0,
    redBlue: 100,
    blueRed: 100,
    blueBlue: 0,
  })) as { stepId: string };
  const [, swapped] = await colorsAt(page, at);
  expect(swapped[2]).toBeGreaterThan(swapped[0]);
  await setValues(page, mixer.stepId, { opacity: 0 });

  const gray = (await addLayer(page, 'layer:black-white', {})) as {
    stepId: string;
  };
  const [, red, , blue] = await colorsAt(page, at);
  expect(red[0]).toBe(red[1]);
  expect(red[1]).toBe(red[2]);
  // Defaults: reds 40%, blues 20%: the red patch reads lighter than blue.
  expect(red[0]).toBeGreaterThan(blue[0]);
  await setValues(page, gray.stepId, { reds: 200 });
  const [, brighter] = await colorsAt(page, at);
  expect(brighter[0]).toBeGreaterThan(red[0] + 40);
});

test('texture & clarity, dehaze and color grading as in Lightroom', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 200, '#c8ccd0');
  // A hazy scene: a faint dark ridge under pale air.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#9ca2a8',
    placement: box(0, 0.5, 1, 0.5),
  });
  const [airBefore, ridgeBefore] = await colorsAt(page, [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  const presence = (await addLayer(page, 'layer:presence', {
    dehaze: 80,
  })) as { stepId: string };
  const [, ridge] = await colorsAt(page, [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  // The ridge comes out of the haze: darker against the air.
  expect(ridge[1]).toBeLessThan(ridgeBefore[1] - 15);
  await setValues(page, presence.stepId, { opacity: 0 });

  await addLayer(page, 'layer:color-grading', {
    highlightsHue: 35,
    highlightsSaturation: 80,
    shadowsHue: 190,
    shadowsSaturation: 80,
  });
  const [air] = await colorsAt(page, [[0.5, 0.2]]);
  // The bright air goes warm.
  expect(air[0] - air[2]).toBeGreaterThan(airBefore[0] - airBefore[2] + 10);
});
