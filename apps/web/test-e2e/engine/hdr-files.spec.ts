import {
  densityOf,
  jpegGainMap,
  jpegSegments,
  sdrLight,
  startsWith,
  XMP_MARK,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, pixelPng, type TestFile, test } from '../fixtures';
import {
  addLayer,
  call,
  decode,
  type Exported,
  exported,
  openImage,
  refused,
  start,
} from './agent';
import { serveAvif } from './avif';
import { encoded, type LightPicture, lightPictureOf, pixelAt } from './light';

/*
 * An HDR photo's files (E-09), as an agent makes them: a bracket merged so
 * its light is kept, saved as a JPEG and an AVIF with a gain map, and
 * opened again. jSquash's own encoder and decoder make and read the AVIF.
 */

const WIDTH = 240;
const HEIGHT = 120;

/** A smooth sky: light from 1/16 of white to four times it, warmer down. */
const skyAt = (x: number, y: number): [number, number, number] => {
  const light = 2 ** (-4 + (6 * x) / (WIDTH - 1));
  return [
    light,
    light * (1 - (0.3 * y) / HEIGHT),
    light * (1 - (0.5 * y) / HEIGHT),
  ];
};

const shot = (stops: number): TestFile => ({
  name: `sky ${stops}.png`,
  mimeType: 'image/png',
  buffer: pixelPng(WIDTH, HEIGHT, (x, y) => {
    const [r, g, b] = skyAt(x, y).map((l) =>
      Math.round(255 * encoded(Math.min(1, l * 2 ** stops))),
    );
    return [r, g, b];
  }),
});

/** The sky's bracket merged by its light: the photo's id. */
async function mergedSky(page: Page) {
  const photo = await openImage(page, shot(0));
  const others = [
    await openImage(page, shot(2)),
    await openImage(page, shot(-2)),
  ];
  await addLayer(
    page,
    'layer:stack',
    { photos: others, mode: 'light', align: false },
    null,
    photo,
  );
  return photo;
}

/** The photo's file in `format`, with its light past white or without. */
async function fileOf(
  page: Page,
  photo: string,
  values: Record<string, unknown>,
) {
  const { stepId } = await addLayer(page, 'layer:encode', values, null, photo);
  const file = await exported(page, { photoId: photo });
  await call(page, 'remove', { photoId: photo, id: stepId });
  return file;
}

const again = (page: Page, file: Exported) =>
  openImage(page, {
    name: `again.${file.mimeType.split('/')[1]}`,
    mimeType: file.mimeType,
    buffer: file.bytes,
  });

/** How many stops the light past white of `got` is from `want`'s, for 95 % of those pixels. */
function stopsApart(got: LightPicture, want: LightPicture): number {
  expect([got.width, got.height]).toEqual([want.width, want.height]);
  const apart: number[] = [];
  for (let y = 0; y < want.height; y++) {
    for (let x = 0; x < want.width; x++) {
      const meant = Math.max(...pixelAt(want, x, y));
      if (meant <= 1.05) continue;
      const there = Math.max(...pixelAt(got, x, y));
      apart.push(Math.abs(Math.log2(there / meant)));
    }
  }
  expect(apart.length).toBeGreaterThan(1000);
  apart.sort((a, b) => a - b);
  return apart[Math.floor(apart.length * 0.95)];
}

for (const format of ['image/jpeg', 'image/avif'] as const) {
  test(`a merged bracket saved as an HDR ${format.split('/')[1]} opens again with its light, and without HDR it is its SDR picture`, async ({
    page,
  }) => {
    await serveAvif(page);
    await start(page);
    const photo = await mergedSky(page);
    const light = await lightPictureOf(page, photo);
    const values = { format, quality: 92 };
    const hdr = await fileOf(page, photo, { ...values, hdr: true });
    expect(hdr.mimeType).toBe(format);
    const back = await lightPictureOf(page, await again(page, hdr));
    expect(stopsApart(back, light)).toBeLessThan(0.1);
    expect(Math.max(...Array.from(back.data))).toBeGreaterThan(3.5);

    // Whoever knows no gain maps sees the file saved without: one picture.
    const sdr = await fileOf(page, photo, values);
    expect(sdr.bytes.length).toBeLessThan(hdr.bytes.length);
    const points: [number, number][] = [0.1, 0.4, 0.67, 0.8, 0.95].flatMap(
      (x) => [
        [x, 0.02],
        [x, 0.9],
      ],
    );
    const [front, plain] = [
      await decode(page, hdr, points),
      await decode(page, sdr, points),
    ];
    expect(front.pixels).toEqual(plain.pixels);
    for (const [k, [x, y]] of points.entries()) {
      const at = [Math.floor(WIDTH * x), Math.floor(HEIGHT * y)] as const;
      const lights = skyAt(...at);
      const most = Math.max(...lights);
      for (const [c, l] of lights.entries()) {
        const want = 255 * encoded((l * sdrLight(most)) / most);
        expect(
          Math.abs(front.pixels[k][c] - want),
          `${x},${y} channel ${c}`,
        ).toBeLessThanOrEqual(4);
      }
    }
  });
}

test('an HDR JPEG kept under a size, at a resolution, with a title and no place: one file that still opens with its light', async ({
  page,
}) => {
  await start(page);
  const photo = await mergedSky(page);
  const light = await lightPictureOf(page, photo);
  await call(page, 'set_metadata', {
    ids: [photo],
    title: 'Evening sky',
    copyright: '© 2026 Someone',
    location: { latitude: 37.5, longitude: 127.02 },
  });
  await call(page, 'guides', {
    photoId: photo,
    action: 'settings',
    settings: { ppi: 300 },
  });
  const file = await fileOf(page, photo, {
    format: 'image/jpeg',
    hdr: true,
    mode: 'size',
    targetKB: 14,
    shrink: false,
  });
  expect(file.bytes.length).toBeLessThanOrEqual(14_000);
  const bytes = new Uint8Array(file.bytes);
  const segments = jpegSegments(bytes)?.segments ?? [];
  const xmps = segments.filter((each) => startsWith(bytes, each, XMP_MARK));
  expect(xmps).toHaveLength(1);
  const text = file.bytes.toString('utf8');
  expect(text).toContain('Evening sky');
  expect(text).toContain('© 2026 Someone');
  expect(text).not.toMatch(/GPS|37\.5|127\.02/);
  expect(densityOf(bytes)).toBe(300);
  expect(await jpegGainMap(new Blob([bytes]))).not.toBeNull();
  const back = await lightPictureOf(page, await again(page, file));
  expect(stopsApart(back, light)).toBeLessThan(0.15);
});

test('an AVIF is an AVIF, in the photo’s colors; without its encoder there is no file, and why is said', async ({
  page,
}) => {
  const served = await serveAvif(page, { encoder: false });
  await start(page);
  const photo = await openImage(page, {
    name: 'plain.png',
    mimeType: 'image/png',
    buffer: pixelPng(64, 48, (x) => (x < 32 ? [200, 40, 30] : [20, 90, 220])),
  });
  await addLayer(
    page,
    'layer:encode',
    { format: 'image/avif', quality: 90, hdr: true },
    null,
    photo,
  );
  const why = await refused(page, 'export', {
    photoId: photo,
    saveFor: 'original',
  });
  expect(why).toContain('Check the connection');
  // The connection is back: asked again, it is made.
  served.encoder = true;
  const file = await exported(page, { photoId: photo });
  expect(file.mimeType).toBe('image/avif');
  expect(file.bytes.subarray(4, 12).toString('latin1')).toBe('ftypavif');
  // An ordinary photo: no gain map, whatever was asked.
  expect(file.bytes.includes('tmap')).toBe(false);
  const { pixels } = await decode(page, file, [
    [0.25, 0.5],
    [0.75, 0.5],
  ]);
  const near = (got: number[], want: number[]) =>
    want.every((v, c) => Math.abs(got[c] - v) <= 4);
  expect(near(pixels[0], [200, 40, 30])).toBe(true);
  expect(near(pixels[1], [20, 90, 220])).toBe(true);
});
