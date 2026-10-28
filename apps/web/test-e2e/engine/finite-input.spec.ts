import {
  decodeExr,
  decodeTiffFloat,
  encodeDeepTiff,
  encodeExr,
  type FloatPicture,
} from '@photo/engine/testing';
import { expect, test } from '../fixtures';
import { addLayer, type Exported, exported, openImage, start } from './agent';

/*
 * What a float file holds that carries no light, cleaned where it comes
 * into the engine (`core/finite.ts`): NaN 0, ±∞ ±65504, every finite
 * value as it is. A blur and a merge over it then never spread a NaN or
 * make one of ∞ − ∞: everything that comes out is finite. The file
 * itself is never changed (its decoders give back its bits).
 */

const WIDTH = 64;
const HEIGHT = 48;

/** What each bad pixel holds, as a 32-bit float's bits. */
const BAD: [x: number, y: number, bits: number][] = [
  [10, 10, 0x7fc00000], // NaN
  [20, 10, 0xffc00000], // NaN, its sign set
  [30, 10, 0x7f800000], // +∞
  [40, 10, 0xff800000], // −∞
  // +∞ beside −∞: a blur over them would make ∞ − ∞.
  [50, 30, 0x7f800000],
  [51, 30, 0xff800000],
];

/** A gray ramp with the bad pixels in it (all three colors), opaque. */
function ramp(): FloatPicture {
  const data = new Float32Array(WIDTH * HEIGHT * 4);
  const bits = new Uint32Array(data.buffer);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const p = (y * WIDTH + x) * 4;
      data.fill(0.2 + (0.6 * x) / WIDTH, p, p + 3);
      data[p + 3] = 1;
    }
  }
  for (const [x, y, value] of BAD) {
    const p = (y * WIDTH + x) * 4;
    bits.fill(value, p, p + 3);
  }
  return { width: WIDTH, height: HEIGHT, data };
}

/** The exported file's floats, as it holds them. */
async function floatsOf(file: Exported) {
  const bytes = new Uint8Array(file.bytes);
  const picture =
    file.mimeType === 'image/x-exr'
      ? await decodeExr(bytes)
      : await decodeTiffFloat(bytes);
  return picture;
}

/** The values that are not finite. */
const nonFinite = ({ data }: FloatPicture) =>
  data.filter((v) => !Number.isFinite(v)).length;

test('a float file’s NaN and ±∞ come in as 0 and ±65504, and nothing made of them is NaN or ∞', async ({
  page,
}) => {
  await start(page);
  const exr = await openImage(page, {
    name: 'bad.exr',
    mimeType: 'image/x-exr',
    // Half floats keep NaN and ∞ as they are.
    buffer: Buffer.from(await encodeExr(ramp(), { pixelType: 'half' })),
  });
  const tiff = await openImage(page, {
    name: 'bad.tif',
    mimeType: 'image/tiff',
    buffer: Buffer.from(await encodeDeepTiff(ramp(), { bits: 32 })),
  });

  // As opened: NaN is 0, ±∞ the most a half holds (of the file's own
  // values, linear light), the ramp as it was; saved again, as it was
  // to float32's rounding.
  const opened = await floatsOf(
    await exported(page, { photoId: tiff, bits: 32 }),
  );
  expect(nonFinite(opened)).toBe(0);
  const at = (x: number, y: number) => opened.data[(y * WIDTH + x) * 4];
  expect(at(10, 10)).toBe(0);
  expect(at(20, 10)).toBe(0);
  expect(Math.abs(at(30, 10) / 65504 - 1)).toBeLessThanOrEqual(1e-6);
  expect(Math.abs(at(40, 10) / -65504 - 1)).toBeLessThanOrEqual(1e-6);
  expect(at(5, 5)).toBeGreaterThan(0);

  // A blur over them, and a merge of both files.
  await addLayer(page, 'layer:blur', null, null, exr);
  await addLayer(page, 'layer:blur', null, null, tiff);
  await addLayer(
    page,
    'layer:stack',
    { photos: [tiff], mode: 'median', align: false },
    null,
    exr,
  );
  for (const photoId of [exr, tiff]) {
    const made = await floatsOf(await exported(page, { photoId, bits: 32 }));
    expect(made.width).toBe(WIDTH);
    expect(nonFinite(made), photoId).toBe(0);
  }
});
