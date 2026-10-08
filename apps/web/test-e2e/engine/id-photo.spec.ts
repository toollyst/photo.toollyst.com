import { expect, stubCutoutModel, stubFaceModel, test } from '../fixtures';
import { call, near, output, start } from './agent';

/*
 * An ID photo in one call (docs/local-models.md): the face model finds the
 * face, the passport photo step crops around it to the rules, the cutout
 * model whitens the background, and the file stays under a size. Both
 * models are stand-ins; the exported file is checked.
 *
 * The portrait is 1200 × 1600 with the stand-in face at (0.5, 0.45), 0.25
 * wide: its forehead top at row 460, its chin at row 980, so the crown the
 * edit estimates (CROWN_SHARE 0.35 of the face above the forehead) is at
 * row 278. Bands mark them: blue above the crown, skin to the chin, dark
 * under it, and noise down the left edge to give the JPEG something to
 * squeeze. A 3 × 4 cm résumé photo has no head size in its rules, so the
 * head is 60% of the height, with a third of the 40% left above it: the
 * crown at 13.3% of the print and the chin at 73.3%.
 */

const BLUE = [40, 80, 200];
const SKIN = [200, 150, 110];
const DARK = [30, 30, 30];
const WHITE = [255, 255, 255];

test('makes a 3 × 4 cm résumé photo around the face, on white, under a size limit', async ({
  page,
}) => {
  await stubFaceModel(page, [{ x: 0.5, y: 0.45, size: 0.25 }]);
  await stubCutoutModel(page);
  await start(page);
  const portrait = await page.evaluate(
    async ({ blue, skin, dark }) => {
      const width = 1200;
      const height = 1600;
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const fill = (color: number[], y: number, to: number) => {
        context.fillStyle = `rgb(${color.join(',')})`;
        context.fillRect(0, y, width, to - y);
      };
      fill(blue, 0, 278);
      fill(skin, 278, 980);
      fill(dark, 980, height);
      const noise = context.createImageData(500, height);
      for (let i = 0; i < noise.data.length; i++) {
        noise.data[i] = i % 4 === 3 ? 255 : (i * 2654435761) % 251;
      }
      context.putImageData(noise, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      let text = '';
      for (const byte of new Uint8Array(await blob.arrayBuffer())) {
        text += String.fromCharCode(byte);
      }
      return btoa(text);
    },
    { blue: BLUE, skin: SKIN, dark: DARK },
  );
  await call(page, 'open_image', {
    name: 'portrait.png',
    mimeType: 'image/png',
    data: portrait,
    photoId: null,
  });

  // With no limit, the noise makes a file well over 20 KB.
  const free = await call(page, 'id_photo', {
    photoId: null,
    spec: '30x40',
    maxKB: 0,
  });
  expect(free).toMatchObject({
    changed: true,
    proposed: false,
    spec: '3 × 4 cm · Korea résumé · 354×472 px JPEG',
    head: { size: '24.0 mm', rule: 'none set' },
    above: '5.3 mm',
    centred: true,
    background: expect.stringContaining('replaced with #ffffff'),
  });
  expect((free.file as { kb: number }).kb).toBeGreaterThan(30);

  const capped = await call(page, 'id_photo', {
    photoId: null,
    spec: '30x40',
    maxKB: 20,
  });
  expect(capped).toMatchObject({ limitKB: 20, file: { ok: true } });

  // Crown at 13.3% and chin at 73.3% of the print; the face's middle in the
  // middle (the stand-in cutout keeps the left half as the person, so the
  // bands are read there and the white on the right).
  const file = await output(page, [
    [0.45, 0.09],
    [0.45, 0.18],
    [0.45, 0.69],
    [0.45, 0.78],
    [0.75, 0.5],
  ]);
  expect(file).toMatchObject({
    mimeType: 'image/jpeg',
    width: 354,
    height: 472,
  });
  expect(file.bytes.length).toBeLessThanOrEqual(20_000);
  const [above, crown, chin, below, background] = file.pixels.map((pixel) =>
    pixel.slice(0, 3),
  );
  expect(near(above, BLUE, 30), `above the crown ${above}`).toBe(true);
  expect(near(crown, SKIN, 30), `under the crown ${crown}`).toBe(true);
  expect(near(chin, SKIN, 30), `above the chin ${chin}`).toBe(true);
  expect(near(below, DARK, 30), `under the chin ${below}`).toBe(true);
  expect(near(background, WHITE, 12), `background ${background}`).toBe(true);
});

test('a Korean passport photo keeps the background the rules ask to be taken, at 413 × 531', async ({
  page,
}) => {
  await stubFaceModel(page, [
    { x: 0.3, y: 0.4, size: 0.2 },
    { x: 0.7, y: 0.45, size: 0.2 },
  ]);
  await start(page);
  await call(page, 'open_image', {
    name: 'two.png',
    mimeType: 'image/png',
    data: Buffer.from(
      await page.evaluate(async () => {
        const canvas = new OffscreenCanvas(1600, 1200);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.fillStyle = 'rgb(120, 160, 90)';
        context.fillRect(0, 0, 1600, 1200);
        const blob = await canvas.convertToBlob({ type: 'image/png' });
        return [...new Uint8Array(await blob.arrayBuffer())];
      }),
    ).toString('base64'),
    photoId: null,
  });
  const made = await call(page, 'id_photo', {
    photoId: null,
    face: 2,
    spec: '35x45',
  });
  expect(made).toMatchObject({
    head: { size: '34.0 mm', rule: '32–36 mm, chin to crown', ok: true },
    centred: true,
    limitKB: 500,
    background: expect.stringContaining('reject a background removed'),
    file: { ok: true },
  });
  const file = await output(page, [[0.5, 0.5]]);
  expect(file).toMatchObject({ width: 413, height: 531 });
  expect(file.bytes.length).toBeLessThanOrEqual(500_000);
  expect(near(file.pixels[0].slice(0, 3), [120, 160, 90], 6)).toBe(true);
});
