import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../fixtures';
import { call, decode, near, newCanvas, type Point, start } from './agent';

/*
 * Lightroom's Export: several photos made into files the same way (size,
 * sharpening, a watermark, names, metadata), from a preset or settings.
 */

const SETTINGS: Record<string, unknown> = {
  format: null,
  quality: null,
  limitKB: null,
  fit: null,
  width: null,
  height: null,
  long: null,
  short: null,
  megapixels: null,
  percent: null,
  unit: null,
  enlarge: null,
  ppi: null,
  colorSpace: null,
  sharpen: null,
  sharpenAmount: null,
  metadata: null,
  watermark: null,
  noWatermark: null,
  names: null,
  start: null,
};

const WATERMARK: Record<string, unknown> = {
  text: null,
  picture: null,
  color: null,
  opacity: null,
  size: null,
  anchor: null,
  inset: null,
};

type Made = {
  name: string;
  mimeType: string;
  bytes: Buffer;
  files: { photoId: string; name: string; width: number; height: number }[];
};

/** export_photos as a tool: its file and what it says about it. */
async function exportPhotos(
  page: Page,
  args: {
    photoIds?: string[] | null;
    preset?: string | null;
    settings?: Record<string, unknown> | null;
  },
): Promise<Made> {
  const result = await callTool(
    page,
    'export_photos',
    {
      photoIds: args.photoIds ?? null,
      preset: args.preset ?? null,
      settings:
        args.settings === undefined || args.settings === null
          ? null
          : { ...SETTINGS, ...args.settings },
      save: null,
    },
    'ask',
  );
  if (result.isError) throw new Error(`export_photos failed: ${result.text}`);
  const [file] = result.content as unknown as {
    resource: { mimeType: string; blob: string };
  }[];
  const about = JSON.parse(result.text) as Omit<Made, 'bytes'>;
  return { ...about, bytes: Buffer.from(file.resource.blob, 'base64') };
}

/** The files of a stored (uncompressed) ZIP, by name. */
function unzip(zip: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const size = zip.readUInt32LE(at + 18);
    const nameLength = zip.readUInt16LE(at + 26);
    const extra = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8');
    const start = at + 30 + nameLength + extra;
    files.set(name, zip.subarray(start, start + size));
    at = start + size;
  }
  return files;
}

const picture = (page: Page, bytes: Buffer, type: string, points: Point[]) =>
  decode(page, { base64: bytes.toString('base64'), mimeType: type }, points);

const RED = [255, 0, 0];
const GREEN = [0, 255, 0];

test('photos come out the same way: sized each its way round, marked, named', async ({
  page,
}) => {
  await start(page);
  const wide = await newCanvas(page, 600, 400, '#ff0000', 'Wide');
  const tall = await newCanvas(page, 400, 600, '#ff0000', 'Tall');
  const made = await exportPhotos(page, {
    photoIds: [wide, tall],
    settings: {
      format: 'png',
      fit: 'long',
      long: 300,
      names: 'trip-{n:2}-{name}',
      start: 1,
      watermark: {
        ...WATERMARK,
        text: 'WWWW',
        color: '#ffffff',
        opacity: 100,
        size: 20,
        anchor: 'bottom-right',
      },
    },
  });
  expect(made.mimeType).toBe('application/zip');
  expect(
    made.files.map(({ name, width, height }) => [name, width, height]),
  ).toEqual([
    ['trip-01-Wide 600×400.png', 300, 200],
    ['trip-02-Tall 400×600.png', 200, 300],
  ]);
  const files = unzip(made.bytes);
  const first = files.get('trip-01-Wide 600×400.png');
  if (!first) throw new Error(`no file in ${[...files.keys()]}`);
  // The mark at the bottom right, none at the top left.
  const corner: Point[] = [];
  for (let x = 0.6; x < 0.95; x += 0.02) {
    for (let y = 0.7; y < 0.95; y += 0.02) corner.push([x, y]);
  }
  const shot = await picture(page, first, 'image/png', [[0.1, 0.1], ...corner]);
  expect(shot).toMatchObject({ width: 300, height: 200 });
  expect(near(shot.pixels[0], RED, 2)).toBe(true);
  expect(
    shot.pixels.slice(1).some((pixel) => near(pixel, [255, 255, 255], 30)),
  ).toBe(true);
});

test('a picture watermark is another open photo, in its corner, its shape kept', async ({
  page,
}) => {
  await start(page);
  const photo = await newCanvas(page, 400, 400, '#ff0000', 'Card');
  const logo = await newCanvas(page, 200, 100, '#00ff00', 'Logo');
  const made = await exportPhotos(page, {
    photoIds: [photo],
    settings: {
      format: 'png',
      watermark: {
        ...WATERMARK,
        picture: logo,
        size: 50,
        inset: 0,
        anchor: 'top-left',
        opacity: 100,
      },
    },
  });
  // One photo: the file on its own.
  expect(made).toMatchObject({
    name: 'Card 400×400.png',
    mimeType: 'image/png',
  });
  const shot = await picture(page, made.bytes, 'image/png', [
    [0.1, 0.1],
    [0.4, 0.2],
    [0.1, 0.4],
    [0.9, 0.9],
  ]);
  // 200 × 100 of the 400 × 400 photo, at the top left.
  expect(near(shot.pixels[0], GREEN, 2)).toBe(true);
  expect(near(shot.pixels[1], GREEN, 2)).toBe(true);
  expect(near(shot.pixels[2], RED, 2)).toBe(true);
  expect(near(shot.pixels[3], RED, 2)).toBe(true);
});

test('what the person wrote goes in as asked; a preset kept and used', async ({
  page,
}) => {
  await start(page);
  const photo = await newCanvas(page, 300, 200, '#336699', 'Harbour');
  await call(page, 'set_metadata', {
    ids: [photo],
    rating: null,
    flag: null,
    label: null,
    keywords: ['sea'],
    addKeywords: null,
    removeKeywords: null,
    title: 'Dusk at the harbour',
    caption: null,
    creator: 'Ana',
    copyright: '© Ana',
  });
  const all = await exportPhotos(page, {
    photoIds: [photo],
    settings: { metadata: 'all' },
  });
  expect(all.mimeType).toBe('image/jpeg');
  expect(all.bytes.toString('latin1')).toContain('Dusk at the harbour');
  const some = await exportPhotos(page, {
    photoIds: [photo],
    settings: { metadata: 'copyright' },
  });
  expect(some.bytes.toString('latin1')).not.toContain('Dusk at the harbour');
  expect(some.bytes.toString('utf8')).toContain('© Ana');
  const none = await exportPhotos(page, {
    photoIds: [photo],
    settings: { metadata: 'none' },
  });
  expect(none.bytes.toString('utf8')).not.toContain('© Ana');

  // A preset of the person's, then an export with it.
  await call(page, 'export_presets', {
    action: 'save',
    name: 'Small WebP',
    from: 'For the web',
    settings: { ...SETTINGS, format: 'webp', long: 120 },
  });
  const listed = await call(
    page,
    'export_presets',
    { action: 'list', name: null, from: null, settings: null },
    'ask',
  );
  expect(
    (listed.presets as { name: string }[]).map((preset) => preset.name),
  ).toContain('Small WebP');
  const small = await exportPhotos(page, {
    photoIds: [photo],
    preset: 'small webp',
  });
  expect(small).toMatchObject({
    mimeType: 'image/webp',
    name: 'Harbour 300×200.webp',
  });
  expect(small.files[0]).toMatchObject({ width: 120, height: 80 });
});

/** A picture's first pixel as its numbers say (no color management) and as shown (managed). */
const numbersAndShown = (page: Page, bytes: Buffer, type: string) =>
  page.evaluate(
    async ({ data, type }) => {
      const blob = new Blob(
        [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
        { type },
      );
      const read = async (conversion: ColorSpaceConversion) => {
        const bitmap = await createImageBitmap(blob, {
          colorSpaceConversion: conversion,
        });
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(bitmap, 0, 0);
        return [...context.getImageData(1, 1, 1, 1).data.slice(0, 3)];
      };
      return { numbers: await read('none'), shown: await read('default') };
    },
    { data: bytes.toString('base64'), type },
  );

test('photos come out in another color space, its profile in the file', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 40, 30, '#ff0000', 'Red');
  for (const format of ['png', 'jpeg'] as const) {
    const made = await exportPhotos(page, {
      settings: { format, colorSpace: 'adobe-rgb' },
    });
    const bytes = made.bytes;
    if (format === 'png') {
      expect(bytes.includes(Buffer.from('iCCP'))).toBe(true);
      expect(bytes.includes(Buffer.from('Adobe RGB (1998)'))).toBe(true);
    } else {
      expect(bytes.includes(Buffer.from('ICC_PROFILE\0'))).toBe(true);
    }
    // sRGB red is (219, 0, 0) in Adobe RGB; shown through the profile, red again.
    const { numbers, shown } = await numbersAndShown(
      page,
      bytes,
      made.mimeType,
    );
    expect(near(numbers, [219, 0, 0], format === 'png' ? 3 : 8)).toBe(true);
    expect(near(shown, RED, format === 'png' ? 3 : 8)).toBe(true);
  }
  // sRGB stays as it was: no profile.
  const plain = await exportPhotos(page, { settings: { format: 'png' } });
  expect(plain.bytes.includes(Buffer.from('iCCP'))).toBe(false);
});

test('Export for Screens: every scale, and each artboard on its own', async ({
  page,
}) => {
  await start(page);
  const icon = await newCanvas(page, 100, 50, '#ff0000', 'Icon');
  const made = await exportPhotos(page, {
    photoIds: [icon],
    settings: { screens: 'ios' },
  });
  expect(
    made.files.map(({ name, width, height }) => [name, width, height]),
  ).toEqual([
    ['Icon 100×50.png', 100, 50],
    ['Icon 100×50@2x.png', 200, 100],
    ['Icon 100×50@3x.png', 300, 150],
  ]);

  const cards = (await call(page, 'new_canvas', {
    width: 300,
    height: 200,
    background: '#0000ff',
    name: 'Cards',
    pages: 2,
    gap: 50,
  })) as { photoId: string };
  const boards = await exportPhotos(page, {
    photoIds: [cards.photoId],
    settings: {
      screens: [{ scale: 2, suffix: '@2x', format: 'webp' }],
    },
  });
  expect(
    boards.files.map(({ name, width, height }) => [name, width, height]),
  ).toEqual([
    ['Cards 650×200-Artboard 1@2x.webp', 600, 400],
    ['Cards 650×200-Artboard 2@2x.webp', 600, 400],
  ]);
});
