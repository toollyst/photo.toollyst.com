import { expect, pixelPng, stubDeblurModel, test } from '../../fixtures';
import {
  addLayer,
  colorsAt,
  openImage,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * Shake reduction (docs/build/items/N-30.md): the deblur model on the
 * device runs over the picture in overlapping tiles, or over a smaller one
 * whose change is laid back on it. The model is a stand-in that makes each
 * tile's edges steeper (`stubDeblurModel`); what the real one does of a
 * shaken photo was measured apart.
 */

const [WIDTH, HEIGHT] = [900, 600];
/** From dark to light within 16 pixels round the middle, as a shake leaves an edge. */
const edge = (x: number) =>
  Math.round(60 + 140 * Math.min(1, Math.max(0, (x - WIDTH / 2 + 8) / 16)));
const smeared = () => ({
  name: 'smeared.png',
  mimeType: 'image/png',
  buffer: pixelPng(WIDTH, HEIGHT, (x) => [edge(x), edge(x), edge(x)]),
});

/** How far dark and light are overshot beside the edge, and the middle of each side. */
async function read(page: Parameters<typeof colorsAt>[0]) {
  const at = (x: number): [number, number] => [(x + 0.5) / WIDTH, 0.5];
  const [dark, before, after, light] = await colorsAt(page, [
    at(40),
    at(WIDTH / 2 - 9),
    at(WIDTH / 2 + 8),
    at(WIDTH - 40),
  ]);
  return {
    dark: dark[0],
    light: light[0],
    steeper: light[0] - dark[0] + (after[0] - light[0]) + (dark[0] - before[0]),
  };
}

for (const [shake, runs] of [
  ['small', 4],
  ['medium', 1],
  ['large', 2],
] as const) {
  test(`an edge a ${shake} shake smeared comes out steeper, the rest as it was; at strength 0 all is`, async ({
    page,
  }) => {
    const asked: string[] = [];
    await stubDeblurModel(page, { ran: ({ model }) => void asked.push(model) });
    await start(page);
    await openImage(page, smeared());
    const was = await read(page);
    const { stepId } = await addLayer(page, 'layer:deblur', { shake });
    const now = await read(page);
    expect(now.steeper).toBeGreaterThan(was.steeper + 2);
    expect(Math.abs(now.dark - was.dark)).toBeLessThan(2);
    expect(Math.abs(now.light - was.light)).toBeLessThan(2);
    // 2 × 2 tiles of it whole; a smaller one is one tile.
    expect(asked).toEqual(Array(runs).fill('nafnet-gopro-w64-i8-1'));
    expect((await photoOf(page)).canvas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stepId, toolId: 'layer:deblur' }),
      ]),
    );

    // Another strength is mixed from what the model gave.
    await setValues(page, stepId as string, { strength: 50 });
    const half = await read(page);
    expect(half.steeper).toBeGreaterThan(was.steeper);
    expect(half.steeper).toBeLessThan(now.steeper);
    await setValues(page, stepId as string, { strength: 0 });
    expect(await read(page)).toEqual(was);
    expect(asked).toHaveLength(runs);
  });
}

test('it goes over the noise reduction and under the lens, whichever came first', async ({
  page,
}) => {
  await stubDeblurModel(page);
  await start(page);
  await openImage(page, smeared());
  await addLayer(page, 'layer:lens-correction', { vertical: 5 });
  await addLayer(page, 'layer:deblur', { strength: 0 });
  await addLayer(page, 'layer:denoise', { strength: 0 });
  const { canvas } = await photoOf(page);
  expect((canvas as { toolId: string }[]).map(({ toolId }) => toolId)).toEqual([
    'layer:denoise',
    'layer:deblur',
    'layer:lens-correction',
  ]);
});
