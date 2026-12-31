import { expect, photo, stubUpscaleModel, test } from '../../fixtures';
import {
  addLayer,
  call,
  newCanvas,
  openImage,
  output,
  setValues,
  start,
} from '../agent';

/*
 * Upscaling (docs/local-models.md): the upscale item's model, kept on the
 * device, draws the photo 2 or 4 times larger in tiles. The model is a
 * stand-in (`stubUpscaleModel`: each pixel a block), so an edge must stay
 * where it was, with no seam between the tiles. `check` with a paper says
 * the print dpi of what comes out.
 */

const ORANGE = [220, 120, 60];
const WHITE = [255, 255, 255];

test('upscales 4× and 2× in tiles, an edge where it was, and check gives the dpi on A4', async ({
  page,
}) => {
  await stubUpscaleModel(page);
  await start(page);
  // Orange, with a white diagonal stripe 60 px wide: at the middle row it
  // runs from x 171 to 230, across the tiles' seams.
  await openImage(page, photo('stripe.png', 600, 400));

  const { stepId } = await addLayer(page, 'layer:upscale', { factor: '4' });
  const row = 0.5 + 1 / 1600;
  const spots: [number, number][] = [
    [0.28, row],
    [0.3, row],
    [0.37, row],
    [0.4, row],
  ];
  const big = await output(page, spots);
  expect([big.width, big.height]).toEqual([2400, 1600]);
  // The stripe's edges are where they were, each pixel a block of 4×4.
  expect(big.pixels.map((pixel) => pixel.slice(0, 3))).toEqual([
    ORANGE,
    WHITE,
    WHITE,
    ORANGE,
  ]);

  const check = await call(
    page,
    'check',
    { photoId: null, print: 'A4' },
    'ask',
  );
  // 2400×1600 on landscape A4 (29.7×21 cm): 1600 / 8.27 in.
  expect(check.print).toEqual({
    paper: 'A4',
    cm: [29.7, 21],
    dpi: 194,
    verdict: 'acceptable',
    upscale: { factor: 2, dpi: 387 },
  });

  await setValues(page, stepId as string, { factor: '2' });
  const twice = await output(page, spots);
  expect([twice.width, twice.height]).toEqual([1200, 800]);
  expect(twice.pixels.map((pixel) => pixel.slice(0, 3))).toEqual([
    ORANGE,
    WHITE,
    WHITE,
    ORANGE,
  ]);
});

test('two looks at once wait their turn for the model, and both come back', async ({
  page,
}) => {
  await stubUpscaleModel(page);
  await start(page);
  await openImage(page, photo('stripe.png', 600, 400));
  await addLayer(page, 'layer:upscale', { factor: '2' });
  // The photo computes while an agent looks twice: three runs of the model
  // at once, where the runtime takes one at a time.
  const [shown, checked] = await Promise.all([
    call(
      page,
      'render_photo',
      { photoId: null, longestSide: 256, region: null },
      'ask',
    ),
    call(page, 'check', { photoId: null, print: null }, 'ask'),
  ]);
  expect(shown).toBeTruthy();
  expect(checked.size).toEqual({ width: 1200, height: 800 });
});

test('refuses a result larger than the device can edit, and leaves the photo as it was', async ({
  page,
}) => {
  await stubUpscaleModel(page);
  await start(page);
  // 4× would be 16 800 px wide, past a canvas's 16 384.
  await newCanvas(page, 4200, 3000, '#ffffff', 'large');
  await addLayer(page, 'layer:upscale', { factor: '4' });
  // The step hands its input through, as a failed model does (the person
  // is told on the canvas; an agent is not told yet).
  const file = await output(page);
  expect([file.width, file.height]).toEqual([4200, 3000]);
});
