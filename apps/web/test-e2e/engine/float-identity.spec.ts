import {
  decodeExr,
  decodeTiffFloat,
  encodeDeepTiff,
  encodeExr,
  type FloatPicture,
} from '@photo/engine/testing';
import { expect, test } from '../fixtures';
import { type Exported, exported, openImage, start } from './agent';

/*
 * A float file opened and saved again at 32 bits, nothing done to it,
 * holds the values it held (the high-bit promise for an HDR file):
 * linear light in, through the working space, linear light out, each
 * value within float32's own rounding, 0 exactly 0. Across 0, below
 * black and past white up to 1000.
 */

const WIDTH = 256;
const HEIGHT = 2;

/** The linear values across: 0, below black, the usual range, past white to 1000. */
const LINEAR = Array.from({ length: WIDTH }, (_, x) => {
  if (x === 0) return 0;
  if (x < 16) return -(x / 16) * 0.5;
  if (x < 160) return ((x - 16) / 144) ** 2.2;
  return 1 + ((x - 160) / 95) ** 3 * 999;
});

/** sRGB's curve, odd round 0: the picture's values, so a file of linear light holds `LINEAR`. */
const encodedOf = (l: number) => {
  const a = Math.abs(l);
  return (
    Math.sign(l) * (a <= 0.0031308 ? a * 12.92 : 1.055 * a ** (1 / 2.4) - 0.055)
  );
};

function ramp(): FloatPicture {
  const data = new Float32Array(WIDTH * HEIGHT * 4);
  for (let p = 0; p < WIDTH * HEIGHT; p++) {
    data.fill(encodedOf(LINEAR[p % WIDTH]), p * 4, p * 4 + 3);
    data[p * 4 + 3] = 1;
  }
  return { width: WIDTH, height: HEIGHT, data };
}

const readFile = (bytes: Uint8Array, type: string) =>
  type === 'image/x-exr' ? decodeExr(bytes) : decodeTiffFloat(bytes);

/** The worst relative difference of `after` from `before`, each color value; and 0s that moved. */
function apart(before: FloatPicture, after: FloatPicture) {
  let worst = 0;
  let zeros = 0;
  for (let i = 0; i < before.data.length; i++) {
    if (i % 4 === 3) continue;
    const a = before.data[i];
    const b = after.data[i];
    if (a === 0) {
      if (b !== 0) zeros++;
      continue;
    }
    worst = Math.max(worst, Math.abs(b - a) / Math.abs(a));
  }
  return { worst, zeros };
}

for (const { name, type, file } of [
  {
    name: '32-bit TIFF',
    type: 'image/tiff',
    file: () => encodeDeepTiff(ramp(), { bits: 32 }),
  },
  {
    name: 'half OpenEXR',
    type: 'image/x-exr',
    file: () => encodeExr(ramp(), { pixelType: 'half' }),
  },
]) {
  test(`a ${name} opened and saved at 32 bits holds its values`, async ({
    page,
  }) => {
    await start(page);
    const bytes = await file();
    const before = await readFile(bytes, type);
    const photoId = await openImage(page, {
      name: `ramp.${type === 'image/x-exr' ? 'exr' : 'tif'}`,
      mimeType: type,
      buffer: Buffer.from(bytes),
    });
    const saved: Exported = await exported(page, { photoId, bits: 32 });
    const after = await readFile(new Uint8Array(saved.bytes), saved.mimeType);
    expect(after.width).toBe(WIDTH);
    expect(after.linear).toBe(before.linear);
    const { worst, zeros } = apart(before, after);
    expect(zeros).toBe(0);
    expect(worst).toBeLessThanOrEqual(1e-6);
  });
}
