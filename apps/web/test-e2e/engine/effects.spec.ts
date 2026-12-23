import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  INVERT_CUBE,
  photo,
  solidPhoto,
  stubColorizeModel,
  stubCutoutModel,
  stubDenoiseModel,
  stubFaceModel,
  stubUpscaleModel,
  test,
  zipNames,
} from '../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  decode,
  exported,
  near,
  openImage,
  output,
  photoOf,
  refused,
  setValues,
  start,
  textOf,
  undo,
} from './agent';

/*
 * Engine layers, added as an agent adds them (layer:<kind>): what each
 * makes (sizes, formats, pixels), read from the file export hands back.
 */

const ORANGE: [number, number, number] = [220, 120, 60];

/** The step id of a layer just added (onto no layer). */
const added = async (
  page: Page,
  toolId: string,
  values: Record<string, unknown> | null = null,
  photoId: string | null = null,
) => (await addLayer(page, toolId, values, null, photoId)).stepId as string;

test('resize halves a photo by default, and its scale sets the size', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const step = await added(page, 'layer:resize');
  // A canvas step: not a layer.
  const read = await photoOf(page);
  expect(read.layers).toEqual([]);
  expect(textOf(read.canvas)).toContain('layer:resize');
  expect(await output(page)).toMatchObject({ width: 160, height: 100 });

  await setValues(page, step, { scale: 25 });
  expect(await output(page)).toMatchObject({ width: 80, height: 50 });
});

test('a crop to 1:1 keeps a square of the photo’s height', async ({ page }) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const step = await added(page, 'layer:crop', { aspect: '1:1' });
  expect(await output(page)).toMatchObject({ width: 200, height: 200 });
  // Moved left, still square.
  await setValues(page, step, {
    area: { x: 0, y: 0, width: 0.9, height: 1 },
  });
  expect(await output(page)).toMatchObject({ width: 200, height: 200 });
});

test('undo takes a layer off and redo brings it back; a step hides and is removed', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo());
  const sharpen = await added(page, 'layer:sharpen');
  await undo(page);
  expect(textOf(await photoOf(page))).not.toContain('layer:sharpen');
  await undo(page, null, true);
  expect(textOf(await photoOf(page))).toContain(sharpen);

  const bw = await added(page, 'layer:filter', { look: 'bw' });
  await call(page, 'set_hidden', { photoId: null, id: bw, hidden: true });
  expect((await photoOf(page)).layers).toContainEqual(
    expect.objectContaining({ stepId: bw, hidden: true }),
  );
  // Hidden, the photo keeps its colors.
  const [hidden] = await colorsAt(page, [[0.9, 0.2]]);
  expect(near(hidden, ORANGE)).toBe(true);
  await call(page, 'set_hidden', { photoId: null, id: bw, hidden: false });
  const [gray] = await colorsAt(page, [[0.9, 0.2]]);
  expect(Math.max(...gray) - Math.min(...gray)).toBeLessThanOrEqual(2);

  await call(page, 'remove', { photoId: null, id: sharpen });
  const left = textOf(await photoOf(page));
  expect(left).not.toContain('layer:sharpen');
  expect(left).toContain('layer:filter');
  await undo(page);
  expect(textOf(await photoOf(page))).toContain('layer:sharpen');
});

test('a text layer writes what it is given', async ({ page }) => {
  await start(page);
  await openImage(page, photo());
  await added(page, 'layer:text', {
    text: 'When the build passes',
    position: 'top',
  });
  expect(textOf(await photoOf(page))).toContain('When the build passes');
});

test('a collage fills its spots with the other open photos', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('b.png', 200, 200));
  await openImage(page, photo('c.png', 200, 200));
  // The first one opened last here, so it is the one being edited.
  await openImage(page, photo('a.png', 200, 200));
  const step = await added(page, 'layer:collage');
  const values = (await photoOf(page, null, step)).values as {
    photos: string[];
  };
  expect(values.photos).toHaveLength(2);
  // 2 × 2 grid of squares, 2400 px wide.
  expect(await output(page)).toMatchObject({ width: 2400, height: 2400 });
});

test('joining keeps each photo whole at a shared height, and redraws when one changes', async ({
  page,
}) => {
  await start(page);
  const wide = await openImage(page, photo('wide.png', 200, 100));
  const square = await openImage(page, photo('square.png', 100, 100));
  await added(
    page,
    'layer:collage',
    { layout: 'join-row', gap: 0, padding: 0 },
    square,
  );
  // Aspects 1 + 2 share 2400 px, so the height is 800.
  expect(await output(page, [], square)).toMatchObject({
    width: 2400,
    height: 800,
  });

  // The wide photo cropped to a square: the join becomes two squares.
  await added(page, 'layer:crop', { aspect: '1:1' }, wide);
  // Exported at once, the join waits for the wide photo's new result.
  expect(await output(page, [], square)).toMatchObject({
    width: 2400,
    height: 1200,
  });
});

test('a split saves numbered slides as a ZIP', async ({ page }) => {
  await start(page);
  await openImage(page, photo('pano.png', 600, 200));
  await added(page, 'layer:split', { columns: 3, rows: 1 });
  const file = await exported(page);
  expect(file.name).toBe('pano.zip');
  expect(file.mimeType).toBe('application/zip');
  expect(zipNames(file.bytes)).toEqual([
    'pano-01.png',
    'pano-02.png',
    'pano-03.png',
  ]);
});

/** An output format that saves a JPEG at or under `targetKB`. */
const sizeLimit = (targetKB: number) => ({
  format: 'image/jpeg',
  mode: 'size',
  targetKB,
  shrink: true,
});

test('a size limit saves a JPEG under it', async ({ page }) => {
  await start(page);
  await openImage(page, photo('big.png', 800, 600));
  await added(page, 'layer:encode', sizeLimit(20));
  const file = await exported(page);
  expect(file.mimeType).toBe('image/jpeg');
  expect(file.bytes.length).toBeLessThanOrEqual(20_000);
});

test('a size limit counts KB as 1000 bytes and shrinks before it drops quality', async ({
  page,
}) => {
  await start(page);
  // Noise barely compresses, so 1200×900 can't reach 50 KB without shrinking.
  const noisy = await page.evaluate(async () => {
    const c = new OffscreenCanvas(1200, 900);
    const ctx = c.getContext('2d') as OffscreenCanvasRenderingContext2D;
    const image = ctx.createImageData(1200, 900);
    for (let i = 0; i < image.data.length; i++) {
      image.data[i] = i % 4 === 3 ? 255 : (i * 2654435761) % 251;
    }
    ctx.putImageData(image, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    let text = '';
    for (const byte of new Uint8Array(await blob.arrayBuffer())) {
      text += String.fromCharCode(byte);
    }
    return btoa(text);
  });
  await openImage(page, {
    name: 'noise.png',
    mimeType: 'image/png',
    buffer: Buffer.from(noisy, 'base64'),
  });
  await added(page, 'layer:encode', sizeLimit(50));
  const file = await exported(page);
  expect(file.mimeType).toBe('image/jpeg');
  expect(file.bytes.length).toBeLessThanOrEqual(50_000);
  const { width, height } = await decode(page, file);
  expect(width).toBeLessThan(1200);
  expect(width / height).toBeCloseTo(4 / 3, 1);
});

test('highlights and shadows darken bright areas and keep colors', async ({
  page,
}) => {
  await start(page);
  // An orange photo with a white diagonal stripe.
  await openImage(page, photo('backlit.png', 320, 200));
  const step = await added(page, 'layer:tone', {
    highlights: -40,
    shadows: 40,
  });
  expect(textOf(await photoOf(page))).toContain('highlights -40 · 1 more');
  // On the stripe, and on the orange away from it.
  const points: [number, number][] = [
    [100 / 320, 0.5],
    [0.9, 0.2],
  ];
  const [stripe, orange] = await colorsAt(page, points);
  expect(Math.max(...stripe)).toBeLessThan(245);
  // The orange barely moves and stays orange.
  expect(Math.abs(orange[0] - 220)).toBeLessThan(15);
  expect(orange[0]).toBeGreaterThan(orange[1]);
  expect(orange[1]).toBeGreaterThan(orange[2]);

  await setValues(page, step, { highlights: -100 });
  expect(textOf(await photoOf(page))).toContain('highlights -100');
  const [darker] = await colorsAt(page, points);
  expect(Math.max(...darker)).toBeLessThan(Math.max(...stripe) - 10);
});

test('light & color with tone: an untouched pair changes nothing, highlights darken', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  // The beginner editor's Adjust writes both: brightness & color, and tone.
  await added(page, 'layer:adjust');
  const tone = await added(page, 'layer:tone');
  expect(textOf(await photoOf(page))).toContain('No change');
  await setValues(page, tone, { highlights: -100 });
  expect(textOf(await photoOf(page))).toContain('highlights -100');
  const [stripe] = await colorsAt(page, [[100 / 320, 0.5]]);
  expect(Math.max(...stripe)).toBeLessThan(230);
});

test('the tone curve bends tones per channel', async ({ page }) => {
  await start(page);
  await openImage(page, solidPhoto('gray.png', 120, 80, [64, 64, 64]));
  const straight = [0, 0, 1, 1];
  // A gentle S: a dark gray gets darker.
  const step = await added(page, 'layer:curve', {
    curve: {
      rgb: [0, 0, 0.25, 0.21, 0.75, 0.79, 1, 1],
      red: straight,
      green: straight,
      blue: straight,
    },
  });
  expect(textOf(await photoOf(page))).toContain('curve');
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[54, 54, 54]]);

  const lifted = [0, 0, 64 / 255, 74 / 255, 0.75, 0.79, 1, 1];
  await setValues(page, step, {
    curve: { rgb: lifted, red: straight, green: straight, blue: straight },
  });
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[74, 74, 74]]);

  // Pulling the blue curve down cools nothing but blue.
  await setValues(page, step, {
    curve: {
      rgb: lifted,
      red: straight,
      green: straight,
      blue: [0, 0, 0.25, 0.13, 1, 1],
    },
  });
  const [[r, g, b]] = await colorsAt(page, [[0.5, 0.5]]);
  expect([r, g]).toEqual([74, 74]);
  expect(b).toBeLessThan(60);

  await setValues(page, step, {
    curve: { rgb: straight, red: straight, green: straight, blue: straight },
  });
  expect(textOf(await photoOf(page))).toContain('No change');
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[64, 64, 64]]);
});

test('a LUT from a .cube file recolors the photo, at the opacity set', async ({
  page,
}) => {
  await start(page);
  await openImage(page, solidPhoto('color.png', 120, 80, [200, 100, 40]));
  const step = await added(page, 'layer:lut');
  expect(textOf(await photoOf(page))).toContain('No LUT yet');

  // Not a LUT: it says why, and nothing changes.
  const why = await refused(page, 'set_values', {
    photoId: null,
    stepId: step,
    values: { lut: { name: 'notes', cube: 'hello' } },
    props: null,
  });
  expect(why).toContain('no LUT size');
  expect(textOf(await photoOf(page))).toContain('No LUT yet');

  await setValues(page, step, { lut: { name: '', cube: INVERT_CUBE } });
  expect(textOf(await photoOf(page))).toMatch(/Invert/);
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[55, 155, 215]]);

  // The layer's own opacity mixes it in.
  await setValues(page, step, { opacity: 50 });
  expect(textOf(await photoOf(page))).toContain('opacity 50%');
  const [half] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(half, [128, 128, 128], 2)).toBe(true);
});

test('the color mixer takes the color out of one hue only', async ({
  page,
}) => {
  await start(page);
  // An orange photo with a white diagonal stripe.
  await openImage(page, photo('sunset.png', 320, 200));
  const step = await added(page, 'layer:mixer');
  await setValues(page, step, { orangeSaturation: -100 });
  expect(textOf(await photoOf(page))).toContain('orange saturation -100');
  const [stripe, background] = await colorsAt(page, [
    [100 / 320, 0.5],
    [0.9, 0.2],
  ]);
  // The orange turns almost gray; the white stays white.
  expect(Math.max(...background) - Math.min(...background)).toBeLessThan(40);
  expect(Math.min(...stripe)).toBeGreaterThan(245);
});

/** What a finished file is, whatever the layer made: its type and a check. */
async function expectValidFile(page: Page, toolId: string) {
  const file = await exported(page);
  if (file.mimeType === 'application/pdf') {
    expect(file.bytes.subarray(0, 5).toString('latin1'), toolId).toBe('%PDF-');
    return;
  }
  if (file.mimeType === 'video/mp4') {
    expect(file.bytes.subarray(4, 8).toString('latin1'), toolId).toBe('ftyp');
    return;
  }
  if (file.mimeType === 'application/zip') {
    expect(zipNames(file.bytes).length, toolId).toBeGreaterThan(1);
    return;
  }
  expect(file.mimeType, toolId).toMatch(/^image\//);
  const { width, height } = await decode(page, file);
  expect(width * height, toolId).toBeGreaterThan(0);
}

test.describe('with every model kept', () => {
  // Their files are about 420 MB.
  test.use({ diskProfile: true });

  test('every engine layer adds to a photo and makes a file', async ({
    page,
  }) => {
    // Adds the layers one by one, as help lists them, so it grows with the engine.
    test.setTimeout(180_000);
    await stubCutoutModel(page);
    await stubDenoiseModel(page);
    await stubUpscaleModel(page);
    await stubColorizeModel(page);
    await stubFaceModel(page, [{ x: 0.5, y: 0.5, size: 0.3 }]);
    await start(page);
    await openImage(page, photo('second photo.png'));
    await openImage(page, photo('photo.png', 320, 200));
    const { text } = await callTool(page, 'help', { topic: 'layers' }, 'ask');
    // Camera RAW develops only a photo opened from a RAW file (camera-raw.spec.ts).
    const kinds = [...text.matchAll(/^ {2}(layer:[a-z]+) — /gm)]
      .map(([, toolId]) => toolId)
      .filter((toolId) => toolId !== 'layer:raw');
    expect(kinds.length).toBeGreaterThanOrEqual(40);
    for (const toolId of kinds) {
      await added(page, toolId);
      await expectValidFile(page, toolId);
      await undo(page);
    }
  });
});

test('effects render together at the photo’s size', async ({ page }) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  for (const [toolId, values] of [
    ['layer:hue', { mode: 'shift', shift: 60 }],
    ['layer:hue', { mode: 'colorize', color: 210 }],
    [
      'layer:gradient',
      {
        shape: 'radial',
        from: '#ff5e1a',
        reach: 60,
        mix: 'screen',
        opacity: 80,
      },
    ],
    [
      'layer:gradient',
      { from: '#7b2ff7', to: '#f107a3', reach: 100, mix: 'soft-light' },
    ],
    ['layer:glitch', null],
    ['layer:filter', { look: 'fade', amount: 70 }],
    ['layer:blur', { radius: 0.15 }],
    ['layer:grain', { amount: 30, size: 1.3, color: true }],
    ['layer:halftone', null],
    ['layer:sketch', null],
    ['layer:mirror', null],
  ] as const) {
    await added(page, toolId, values);
  }
  expect(await output(page)).toMatchObject({ width: 320, height: 200 });
});
