import type { Page } from '@playwright/test';

import {
  expect,
  INVERT_CUBE,
  photo,
  solidPhoto,
  stubCutoutModel,
  test,
  zipNames,
} from '../fixtures';
import {
  addTool,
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
 * Tools of the catalogue, added as an agent adds them: what each makes
 * (sizes, formats, pixels), read from the file export hands back.
 * Ported from tools.spec.ts and text-fit.spec.ts, without their screens.
 */

const ORANGE: [number, number, number] = [220, 120, 60];

/** The step id of a tool just added. */
const added = async (
  page: Page,
  toolId: string,
  values: Record<string, unknown> | null = null,
) => (await addTool(page, toolId, values)).stepId as string;

test('resize halves a photo by default, and its scale sets the size', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const step = await added(page, 'resize-image');
  // A canvas step: not a layer.
  const read = await photoOf(page);
  expect(read.layers).toEqual([]);
  expect(textOf(read.canvas)).toContain('resize-image');
  expect(await output(page)).toMatchObject({ width: 160, height: 100 });

  await setValues(page, step, { scale: 25 });
  expect(await output(page)).toMatchObject({ width: 80, height: 50 });
});

test('a crop to 1:1 keeps a square of the photo’s height', async ({ page }) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const step = await added(page, 'crop-image', { aspect: '1:1' });
  expect(await output(page)).toMatchObject({ width: 200, height: 200 });
  // Moved left, still square.
  await setValues(page, step, {
    area: { x: 0, y: 0, width: 0.9, height: 1 },
  });
  expect(await output(page)).toMatchObject({ width: 200, height: 200 });
});

test('undo takes a tool off and redo brings it back; a step hides and is removed', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo());
  const sharpen = await added(page, 'sharpen-image');
  await undo(page);
  expect(textOf(await photoOf(page))).not.toContain('sharpen-image');
  await undo(page, null, true);
  expect(textOf(await photoOf(page))).toContain(sharpen);

  const bw = await added(page, 'black-and-white');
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
  expect(left).not.toContain('sharpen-image');
  expect(left).toContain('black-and-white');
  await undo(page);
  expect(textOf(await photoOf(page))).toContain('sharpen-image');
});

test('text tools write what they are given', async ({ page }) => {
  await start(page);
  await openImage(page, photo());
  await added(page, 'meme-generator', { top: 'When the build passes' });
  expect(textOf(await photoOf(page))).toContain('When the build passes');
});

test('unlisted variants stay out of the catalogue but can be added', async ({
  page,
}) => {
  await start(page);
  const listed = textOf(await call(page, 'list_tools', { category: null }));
  expect(listed).toContain('convert-image');
  expect(listed).not.toContain('png-to-jpg');
  const tool = await call(page, 'get_tool', { toolId: 'png-to-jpg' });
  expect(tool).toMatchObject({ toolId: 'png-to-jpg', zone: 'export' });
  await openImage(page, photo('shot.png'));
  await added(page, 'png-to-jpg');
  expect((await exported(page)).mimeType).toBe('image/jpeg');
});

test('a collage fills its spots with the other open photos', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('b.png', 200, 200));
  await openImage(page, photo('c.png', 200, 200));
  // The first one opened last here, so it is the one being edited.
  await openImage(page, photo('a.png', 200, 200));
  const step = await added(page, 'collage');
  const values = (await photoOf(page, null, step)).values as {
    photos: string[];
  };
  expect(values.photos).toHaveLength(2);
  // 2 × 2 grid of squares, 2400 px wide.
  expect(await output(page)).toMatchObject({ width: 2400, height: 2400 });
});

test('merging keeps each photo whole at a shared height, and redraws when one changes', async ({
  page,
}) => {
  await start(page);
  const wide = await openImage(page, photo('wide.png', 200, 100));
  const square = await openImage(page, photo('square.png', 100, 100));
  await addTool(page, 'merge-images', null, square);
  // Aspects 1 + 2 share 2400 px, so the height is 800.
  expect(await output(page, [], square)).toMatchObject({
    width: 2400,
    height: 800,
  });

  // The wide photo cropped to a square: the merge becomes two squares.
  await addTool(page, 'crop-image', { aspect: '1:1' }, wide);
  // (Exported at once, the merge may still be the one before the crop: it
  // is redrawn once the wide photo's new result is in.)
  await expect
    .poll(async () => {
      const { width, height } = await output(page, [], square);
      return { width, height };
    })
    .toEqual({ width: 2400, height: 1200 });
});

test('a carousel saves numbered slides as a ZIP', async ({ page }) => {
  await start(page);
  await openImage(page, photo('pano.png', 600, 200));
  await added(page, 'carousel-splitter');
  const file = await exported(page);
  expect(file.name).toBe('pano.zip');
  expect(file.mimeType).toBe('application/zip');
  expect(zipNames(file.bytes)).toEqual([
    'pano-01.png',
    'pano-02.png',
    'pano-03.png',
  ]);
});

test('a size limit saves a JPEG under it', async ({ page }) => {
  await start(page);
  await openImage(page, photo('big.png', 800, 600));
  await added(page, 'compress-to-20kb');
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
  await added(page, 'compress-to-50kb');
  const file = await exported(page);
  expect(file.mimeType).toBe('image/jpeg');
  expect(file.bytes.length).toBeLessThanOrEqual(50_000);
  const { width, height } = await decode(page, file);
  expect(width).toBeLessThan(1200);
  expect(width / height).toBeCloseTo(4 / 3, 1);
});

test('a passport photo crops to the chosen document size', async ({ page }) => {
  await start(page);
  await openImage(page, photo('me.png', 800, 1000));
  const step = await added(page, 'passport-photo');
  expect((await photoOf(page)).canvas).toContainEqual(
    expect.objectContaining({ toolId: 'passport-photo' }),
  );
  const file = await output(page);
  expect(file).toMatchObject({ width: 413, height: 531 });
  expect(file.mimeType).toBe('image/jpeg');

  await setValues(page, step, { document: '2x2in' });
  expect(await output(page)).toMatchObject({ width: 600, height: 600 });
});

test('the blur face variant starts with an ellipse over the middle', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('crowd.png', 320, 200));
  const step = await added(page, 'blur-face');
  expect((await photoOf(page, null, step)).values).toMatchObject({
    shape: 'ellipse',
    area: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
  });
  // Next to the stripe, inside the ellipse, the white bleeds into the
  // orange; at the corner, outside it, the stripe stays sharp.
  const [edge, corner] = await colorsAt(page, [
    [118 / 320, 0.5],
    [0.05, 0.05],
  ]);
  expect(edge[1]).toBeGreaterThan(ORANGE[1] + 10);
  expect(near(corner, [255, 255, 255], 6)).toBe(true);
});

test('highlights and shadows darken bright areas and keep colors', async ({
  page,
}) => {
  await start(page);
  // An orange photo with a white diagonal stripe.
  await openImage(page, photo('backlit.png', 320, 200));
  const step = await added(page, 'highlights-shadows');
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

test('adjust light & color has the tone sliders too', async ({ page }) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  const step = await added(page, 'adjust-colors');
  expect(textOf(await photoOf(page))).toContain('No change');
  await setValues(page, step, { highlights: -100 });
  expect(textOf(await photoOf(page))).toContain('highlights -100');
  const [stripe] = await colorsAt(page, [[100 / 320, 0.5]]);
  expect(Math.max(...stripe)).toBeLessThan(230);
});

test('the tone curve bends tones per channel', async ({ page }) => {
  await start(page);
  await openImage(page, solidPhoto('gray.png', 120, 80, [64, 64, 64]));
  // It starts as a gentle S: a dark gray gets darker.
  const step = await added(page, 'tone-curve');
  expect(textOf(await photoOf(page))).toContain('Curve · RGB');
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[54, 54, 54]]);

  const straight = [0, 0, 1, 1];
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
  expect(textOf(await photoOf(page))).toContain('Curve · RGB, blue');
  const [[r, g, b]] = await colorsAt(page, [[0.5, 0.5]]);
  expect([r, g]).toEqual([74, 74]);
  expect(b).toBeLessThan(60);

  await setValues(page, step, {
    curve: { rgb: straight, red: straight, green: straight, blue: straight },
  });
  expect(textOf(await photoOf(page))).toContain('Straight curve');
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[64, 64, 64]]);
});

test('a LUT from a .cube file recolors the photo, at the strength set', async ({
  page,
}) => {
  await start(page);
  await openImage(page, solidPhoto('color.png', 120, 80, [200, 100, 40]));
  const step = await added(page, 'apply-lut');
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

  await setValues(page, step, { strength: 50 });
  expect(textOf(await photoOf(page))).toContain('Invert · 50%');
  const [half] = await colorsAt(page, [[0.5, 0.5]]);
  expect(near(half, [128, 128, 128], 2)).toBe(true);
});

test('the color mixer takes the color out of one hue only', async ({
  page,
}) => {
  await start(page);
  // An orange photo with a white diagonal stripe.
  await openImage(page, photo('sunset.png', 320, 200));
  const step = await added(page, 'hsl-color-mixer');
  await setValues(page, step, { orangeSaturation: -100 });
  expect(textOf(await photoOf(page))).toContain('orange sat -100');
  const [stripe, background] = await colorsAt(page, [
    [100 / 320, 0.5],
    [0.9, 0.2],
  ]);
  // The orange turns almost gray; the white stays white.
  expect(Math.max(...background) - Math.min(...background)).toBeLessThan(40);
  expect(Math.min(...stripe)).toBeGreaterThan(245);
});

/** What a finished file is, whatever the tool made: its type and a check. */
async function expectValidFile(page: Page, toolId: string) {
  const file = await exported(page);
  if (file.mimeType === 'application/pdf') {
    expect(file.bytes.subarray(0, 5).toString('latin1'), toolId).toBe('%PDF-');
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

test('every tool adds to a photo and makes a file', async ({ page }) => {
  // Adds the tools one by one, so it grows with the catalogue.
  test.setTimeout(180_000);
  await stubCutoutModel(page);
  await start(page);
  await openImage(page, photo('second photo.png'));
  await openImage(page, photo('photo.png', 320, 200));
  const { tools } = (await call(page, 'list_tools', { category: null })) as {
    tools: { toolId: string }[];
  };
  expect(tools.length).toBeGreaterThanOrEqual(50);
  for (const { toolId } of tools) {
    await addTool(page, toolId);
    await expectValidFile(page, toolId);
    await undo(page);
  }
});

test('new effects render together at the photo’s size', async ({ page }) => {
  await start(page);
  await openImage(page, photo('photo.png', 320, 200));
  for (const toolId of [
    'auto-enhance',
    'change-hue',
    'tint-photo',
    'light-leak',
    'gradient-overlay',
    'glitch-effect',
    'vhs-effect',
    'halftone-effect',
    'photo-to-sketch',
    'mirror-effect',
  ]) {
    await addTool(page, toolId);
  }
  expect(await output(page)).toMatchObject({ width: 320, height: 200 });
});
