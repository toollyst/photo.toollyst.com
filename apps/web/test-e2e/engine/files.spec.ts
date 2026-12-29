import type { Page } from '@playwright/test';
import { readPsd } from 'ag-psd';

import {
  expect,
  heicPhoto,
  jpegWithExif,
  photo,
  stubAgPsd,
  stubCutoutModel,
  stubHeicDecoder,
  test,
} from '../fixtures';
import {
  addLayer,
  call,
  decode,
  exported,
  openImage,
  output,
  photoOf,
  photos,
  refused,
  setValues,
  start,
  textOf,
} from './agent';

/*
 * Files in and out: HEIC decoded on the way in, metadata left out, the
 * cut-out subject's PNG (layer:cutout), and PDFs of several photos (layer:pdf). Ported from
 * heic.spec.ts, metadata.spec.ts, cutout.spec.ts and pdf.spec.ts, without
 * their screens: photos come in through open_image (the same path as a
 * dropped file) and the files are the ones export hands back.
 */

/** RGBA at the left and right edge, halfway down. */
const EDGES: [number, number][] = [
  [0.02, 0.5],
  [0.98, 0.5],
];

test.describe('HEIC', () => {
  test('a HEIC photo opens as a JPEG through the decoder', async ({ page }) => {
    await stubHeicDecoder(page);
    await start(page);
    await openImage(page, heicPhoto('IMG_0001.HEIC'));
    expect(await photos(page)).toEqual([
      expect.objectContaining({
        name: expect.stringMatching(/^IMG_0001/),
        width: 64,
        height: 48,
      }),
    ]);
    const file = await exported(page);
    expect(file.mimeType).toBe('image/jpeg');
    expect(await decode(page, file)).toMatchObject({ width: 64, height: 48 });
  });

  test('a HEIC photo saved as JPEG is a JPEG', async ({ page }) => {
    await stubHeicDecoder(page);
    await start(page);
    await openImage(page, heicPhoto('one.heic'));
    await addLayer(page, 'layer:encode', {
      format: 'image/jpeg',
      quality: 90,
    });
    expect(textOf((await photoOf(page)).export)).toContain('layer:encode');
    expect((await exported(page)).mimeType).toBe('image/jpeg');
  });

  test('a HEIC photo that can’t be decoded is refused, and others still open', async ({
    page,
  }) => {
    await stubHeicDecoder(page, { fail: true });
    await start(page);
    const why = await refused(page, 'open_image', {
      name: 'broken.heic',
      mimeType: 'image/heic',
      data: heicPhoto('broken.heic').buffer.toString('base64'),
      photoId: null,
    });
    expect(why).toContain('broken.heic');
    await openImage(page, photo('fine.png'));
    expect((await photos(page)).map((each) => each.name)).toEqual(['fine.png']);
  });
});

test('saving the photo again leaves out its camera, date or place', async ({
  page,
}) => {
  await start(page);
  const trip = await jpegWithExif(page);
  // The file as it came in records them.
  expect(trip.buffer.includes(Buffer.from('Pixel Test', 'latin1'))).toBe(true);
  await openImage(page, trip);
  await addLayer(page, 'layer:encode', { quality: 92 });
  expect(textOf((await photoOf(page)).export)).toContain('layer:encode');
  const file = await exported(page);
  expect(file.mimeType).toBe('image/jpeg');
  expect(file.bytes.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(false);
  expect(file.bytes.includes(Buffer.from('Pixel Test', 'latin1'))).toBe(false);
});

test.describe('the background remover', () => {
  test('removing the background keeps the subject on a transparent PNG', async ({
    page,
  }) => {
    // The stand-in model calls the left half of the photo the subject.
    await stubCutoutModel(page, { delay: 1500 });
    await start(page);
    await openImage(page, photo('product.png', 320, 200));
    await addLayer(page, 'layer:cutout');
    await addLayer(page, 'layer:encode', { format: 'image/png' });
    const file = await output(page, EDGES);
    expect(file.mimeType).toBe('image/png');
    const [left, right] = file.pixels;
    expect(left[3]).toBe(255);
    expect(right[3]).toBe(0);
  });

  test('a color background saves an opaque JPEG', async ({ page }) => {
    await stubCutoutModel(page);
    await start(page);
    await openImage(page, photo('product.png', 320, 200));
    await addLayer(page, 'layer:cutout', { background: 'color' });
    await addLayer(page, 'layer:encode', {
      format: 'image/jpeg',
      quality: 92,
    });
    const file = await output(page, EDGES);
    expect(file.mimeType).toBe('image/jpeg');
    const [left, right] = file.pixels;
    // The photo is orange: the subject keeps it, the background turns white.
    expect(left[0] - left[2]).toBeGreaterThan(100);
    expect(right.slice(0, 3).every((value) => value > 245)).toBe(true);
  });

  test('blurring the background keeps the photo’s size and format', async ({
    page,
  }) => {
    await stubCutoutModel(page);
    await start(page);
    await openImage(page, photo('portrait.png', 320, 200));
    await addLayer(page, 'layer:cutout', { background: 'blur' });
    const file = await output(page, EDGES);
    expect(file).toMatchObject({
      mimeType: 'image/png',
      width: 320,
      height: 200,
    });
    expect(file.pixels[1][3]).toBe(255);
  });

  test('a failed model download leaves the photo as it was', async ({
    page,
  }) => {
    await stubCutoutModel(page, { fail: true });
    await start(page);
    await openImage(page, photo('product.png', 320, 200));
    await addLayer(page, 'layer:cutout');
    // The step hands its input through: nothing is cut away. (The person
    // is told on the canvas; an agent is not told yet.)
    const file = await output(page, EDGES);
    expect(file).toMatchObject({ width: 320, height: 200 });
    expect(file.pixels.map((pixel) => pixel[3])).toEqual([255, 255]);
  });
});

/** The pages of a PDF, as their media boxes in points. */
const mediaBoxes = (pdf: string) =>
  [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(
    ([, width, height]) => [Number(width), Number(height)],
  );

/** The values of a photo's PDF step that differ from its defaults. */
async function pdfValues(page: Page, photoId: string) {
  const { export: settings } = await photoOf(page, photoId, 'layers');
  const [pdf] = (settings as { toolId: string; values?: object }[]).filter(
    (step) => step.toolId === 'layer:pdf',
  );
  return pdf.values;
}

test.describe('PDF', () => {
  test('photos become one PDF, in the order they came, each page turned to fit', async ({
    page,
  }) => {
    await start(page);
    const first = await openImage(page, photo('receipt-1.png', 320, 200));
    const second = await openImage(page, photo('receipt-2.png', 200, 320));
    const third = await openImage(page, photo('receipt-3.png', 200, 200));
    await addLayer(page, 'layer:pdf', null, null, first);
    // The other open photos are the next pages, in the order they came; A4.
    expect(await pdfValues(page, first)).toEqual({ photos: [second, third] });
    const pdf = await exported(page, { photoId: first });
    expect(pdf).toMatchObject({
      name: 'receipt-1.pdf',
      mimeType: 'application/pdf',
    });
    const text = pdf.bytes.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    // A4, turned to match each photo: landscape, portrait, portrait.
    expect(mediaBoxes(text)).toEqual([
      [841.89, 595.28],
      [595.28, 841.89],
      [595.28, 841.89],
    ]);
  });

  test('a PDF keeps the page of a photo that is closed: it is read still, out of sight', async ({
    page,
  }) => {
    await start(page);
    const one = await openImage(page, photo('one.png'));
    const two = await openImage(page, photo('two.png'));
    await addLayer(page, 'layer:pdf', null, null, one);
    expect(await pdfValues(page, one)).toEqual({ photos: [two] });
    await call(page, 'close_photo', { photoId: two });
    const pdf = await exported(page, { photoId: one });
    expect(mediaBoxes(pdf.bytes.toString('latin1'))).toHaveLength(2);
  });

  test('photo-size pages are 96 pixels to the inch', async ({ page }) => {
    await start(page);
    const shot = await openImage(page, photo('shot.png', 400, 300));
    const other = await openImage(page, photo('b.png'));
    const { stepId } = await addLayer(page, 'layer:pdf', null, null, shot);
    await setValues(page, stepId as string, { size: 'fit' }, null, shot);
    expect(await pdfValues(page, shot)).toEqual({
      photos: [other],
      size: 'fit',
    });
    const pdf = await exported(page, { photoId: shot });
    // 400 × 300 px is 300 × 225 pt.
    expect(mediaBoxes(pdf.bytes.toString('latin1'))[0]).toEqual([300, 225]);
  });

  test('photo-size pages are as big as the document’s resolution says', async ({
    page,
  }) => {
    await start(page);
    const shot = await openImage(page, photo('shot.png', 600, 300));
    const { stepId } = await addLayer(page, 'layer:pdf', null, null, shot);
    await setValues(page, stepId as string, { size: 'fit' }, null, shot);
    const before = await exported(page, { photoId: shot });
    expect(mediaBoxes(before.bytes.toString('latin1'))[0]).toEqual([450, 225]);
    // Only the resolution changes: the PDF is made again.
    await call(page, 'guides', {
      photoId: shot,
      action: 'settings',
      guides: null,
      layout: null,
      ids: null,
      grid: null,
      settings: { ppi: 300 },
      perspective: null,
    });
    const pdf = await exported(page, { photoId: shot });
    // 600 × 300 px at 300 ppi is 2 × 1 inches: 144 × 72 pt.
    expect(mediaBoxes(pdf.bytes.toString('latin1'))[0]).toEqual([144, 72]);
    // A Photoshop file says it too.
    const psd = await exported(page, { photoId: shot, format: 'psd' });
    expect(
      readPsd(new Uint8Array(psd.bytes), {
        skipLayerImageData: true,
        skipCompositeImageData: true,
      }).imageResources?.resolutionInfo,
    ).toMatchObject({
      horizontalResolution: 300,
      verticalResolution: 300,
      horizontalResolutionUnit: 'PPI',
    });
  });
});
