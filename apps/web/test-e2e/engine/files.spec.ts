import {
  expect,
  heicPhoto,
  jpegWithExif,
  photo,
  stubCutoutModel,
  stubHeicDecoder,
  test,
} from '../fixtures';
import {
  addTool,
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
 * background remover's PNG, and PDFs of several photos. Ported from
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

  test('HEIC to JPG saves a JPEG', async ({ page }) => {
    await stubHeicDecoder(page);
    await start(page);
    await openImage(page, heicPhoto('one.heic'));
    await addTool(page, 'heic-to-jpg');
    expect(textOf((await photoOf(page)).export)).toContain('heic-to-jpg');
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

test('Remove Metadata saves the photo without its camera, date or place', async ({
  page,
}) => {
  await start(page);
  const trip = await jpegWithExif(page);
  // The file as it came in records them.
  expect(trip.buffer.includes(Buffer.from('Pixel Test', 'latin1'))).toBe(true);
  await openImage(page, trip);
  await addTool(page, 'remove-metadata');
  expect(textOf((await photoOf(page)).export)).toContain('remove-metadata');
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
    await addTool(page, 'remove-background');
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
    await addTool(page, 'change-background-color');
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
    await addTool(page, 'blur-background');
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
    await addTool(page, 'remove-background');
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

test.describe('PDF', () => {
  test('photos become one PDF, in the order they came, each page turned to fit', async ({
    page,
  }) => {
    await start(page);
    const first = await openImage(page, photo('receipt-1.png', 320, 200));
    await openImage(page, photo('receipt-2.png', 200, 320));
    await openImage(page, photo('receipt-3.png', 200, 200));
    await addTool(page, 'jpg-to-pdf', null, first);
    expect(textOf((await photoOf(page, first)).export)).toContain(
      '3 pages · A4',
    );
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

  test('a PDF drops the page of a photo that is closed', async ({ page }) => {
    await start(page);
    const one = await openImage(page, photo('one.png'));
    const two = await openImage(page, photo('two.png'));
    await addTool(page, 'image-to-pdf', null, one);
    expect(textOf((await photoOf(page, one)).export)).toContain('2 pages');
    await call(page, 'close_photo', { photoId: two });
    const pdf = await exported(page, { photoId: one });
    expect(mediaBoxes(pdf.bytes.toString('latin1'))).toHaveLength(1);
  });

  test('photo-size pages are 96 pixels to the inch', async ({ page }) => {
    await start(page);
    const shot = await openImage(page, photo('shot.png', 400, 300));
    await openImage(page, photo('b.png'));
    const { stepId } = await addTool(page, 'png-to-pdf', null, shot);
    await setValues(page, stepId as string, { size: 'fit' }, null, shot);
    expect(textOf((await photoOf(page, shot)).export)).toContain('Photo size');
    const pdf = await exported(page, { photoId: shot });
    // 400 × 300 px is 300 × 225 pt.
    expect(mediaBoxes(pdf.bytes.toString('latin1'))[0]).toEqual([300, 225]);
  });
});
