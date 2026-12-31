import { decodePngFloat, heifTestFile, sdrLight } from '@photo/engine/testing';
import { expect, stubHeicDecoder, test } from '../../fixtures';
import {
  addLayer,
  exported,
  openImage,
  photos,
  standInHeifDecoders,
  start,
} from '../agent';
import { encoded } from '../light';

/*
 * HEIC and AVIF at 10 and 12 bits (docs/high-bit-pipeline.md, P2): a
 * phone's 10-bit photo and HDR open through the decoders from the CDN
 * (libheif for HEIC, libavif for AVIF) in the render worker, at their
 * depth, PQ's and HLG's light brought into the working space with SDR's
 * white (203 cd/m²) at 1. The decoders are stood in for; the files are
 * put together in code (their boxes, no coded picture).
 */

/** PQ's signal for light in cd/m² (SMPTE ST 2084). */
function pqSignal(nits: number): number {
  const y = (nits / 10000) ** 0.1593017578125;
  return ((0.8359375 + 18.8515625 * y) / (1 + 18.6875 * y)) ** 78.84375;
}

const TEN = 1023;
const level = (signal: number) => Math.round(signal * TEN);

/**
 * 4 × 1 in PQ, BT.2020, at 10 bits: SDR white, 1000 cd/m², BT.2020's red
 * at white's light, and 100 cd/m² gray.
 */
const PQ_PICTURE = (() => {
  const white = level(pqSignal(203));
  const bright = level(pqSignal(1000));
  const half = level(pqSignal(100));
  return {
    width: 4,
    height: 1,
    bits: 10,
    values: [
      ...[white, white, white, TEN],
      ...[bright, bright, bright, TEN],
      ...[white, 0, 0, TEN],
      ...[half, half, half, TEN],
    ],
  };
})();

/** The photo saved as an 8-bit PNG: its pixels, 0–255. */
async function savedBytes(page: Parameters<typeof start>[0]) {
  await addLayer(page, 'layer:encode', { format: 'image/png', depth: 8 });
  const file = await exported(page);
  const picture = await decodePngFloat(new Uint8Array(file.bytes));
  return Array.from(picture.data, (v) => Math.round(v * 255));
}

for (const [codec, name, mimeType] of [
  ['hevc', 'IMG_0001.HEIC', 'image/heic'],
  ['av1', 'hdr.avif', 'image/avif'],
] as const) {
  test(`a 10-bit PQ ${name.split('.')[1]} opens at its depth, an HDR photo: an 8-bit file of it is its SDR picture, the brighter light told apart from white (P2, E-09)`, async ({
    page,
  }) => {
    const asked = await standInHeifDecoders(page, PQ_PICTURE);
    await start(page);
    await openImage(page, {
      name,
      mimeType,
      buffer: Buffer.from(heifTestFile({ codec, bits: 10, cicp: [9, 16, 9] })),
    });
    expect(asked[codec === 'hevc' ? 'heic' : 'avif']).toBeGreaterThan(0);
    const [photo] = await photos(page);
    expect([photo.width, photo.height]).toEqual([4, 1]);
    const bytes = await savedBytes(page);
    const near = (got: number[], meant: number[]) =>
      got.every((v, i) => Math.abs(v - meant[i]) <= 1.5);
    /** A light's level in the SDR picture. */
    const sdr = (light: number) => encoded(sdrLight(light)) * 255;
    const [white, bright, red] = [1, 1000 / 203, 1.6605].map(sdr);
    // 203 cd/m² is white; 1000 is past it.
    expect(Math.round(white)).toBe(237);
    expect(near(bytes.slice(0, 4), [white, white, white, 255])).toBe(true);
    expect(near(bytes.slice(4, 8), [bright, bright, bright, 255])).toBe(true);
    // BT.2020's red is redder than sRGB's: green and blue below 0, cut.
    expect(near(bytes.slice(8, 12), [red, 0, 0, 255])).toBe(true);
    // 100 cd/m², about half white's light: sRGB's 186.
    expect(Math.abs(bytes[12] - 186)).toBeLessThanOrEqual(2);
  });
}

test('a 12-bit AVIF keeps a step finer than a byte’s until the 8-bit engine rounds it (P2)', async ({
  page,
}) => {
  // sRGB, 12 bits: 2050 and 2052 of 4095 (127.66 and 127.78 of 255) round
  // to the same byte.
  const asked = await standInHeifDecoders(page, {
    width: 2,
    height: 1,
    bits: 12,
    values: [2050, 2050, 2050, 4095, 2052, 2052, 2052, 4095],
  });
  await start(page);
  await openImage(page, {
    name: 'fine.avif',
    mimeType: 'image/avif',
    buffer: Buffer.from(
      heifTestFile({ codec: 'av1', bits: 12, cicp: [1, 13, 6] }),
    ),
  });
  expect(asked.avif).toBeGreaterThan(0);
  const bytes = await savedBytes(page);
  expect(bytes.slice(0, 4)).toEqual([128, 128, 128, 255]);
  expect(bytes.slice(4, 8)).toEqual([128, 128, 128, 255]);
});

test('a deep HEIC opens at 8 bits as before when its decoder can’t load (P2)', async ({
  page,
}) => {
  const asked = await standInHeifDecoders(page, PQ_PICTURE, { fail: true });
  await stubHeicDecoder(page);
  await start(page);
  await openImage(page, {
    name: 'IMG_0002.HEIC',
    mimeType: 'image/heic',
    buffer: Buffer.from(heifTestFile({ codec: 'hevc', bits: 10 })),
  });
  expect(asked.heic).toBeGreaterThan(0);
  // The 8-bit decoder's picture (its stand-in's 64 × 48).
  const [photo] = await photos(page);
  expect([photo.width, photo.height]).toEqual([64, 48]);
});
