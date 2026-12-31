import {
  decodePngFloat,
  decodeTiffFloat,
  densityOf,
  linearIccOf,
  spaceProfile,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../../fixtures';
import {
  addLayer,
  call,
  decode,
  near,
  newCanvas,
  openImage,
  type Point,
  start,
} from '../agent';
import { roughPhoto } from '../models/noise';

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
  bits: null,
  sharpen: null,
  sharpenAmount: null,
  metadata: null,
  place: null,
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
  files: {
    photoId: string;
    name: string;
    width: number;
    height: number;
    note?: string;
  }[];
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
    ['trip-01-Wide.png', 300, 200],
    ['trip-02-Tall.png', 200, 300],
  ]);
  const files = unzip(made.bytes);
  const first = files.get('trip-01-Wide.png');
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
    name: 'Card.png',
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

test('a preset keeps its picture watermark’s logo: the photo closed, it still marks', async ({
  page,
}) => {
  await start(page);
  const photo = await newCanvas(page, 400, 400, '#ff0000', 'Card');
  const logo = await newCanvas(page, 200, 100, '#00ff00', 'Logo');
  const saved = await call(page, 'export_presets', {
    action: 'save',
    name: 'Signed',
    from: null,
    settings: {
      ...SETTINGS,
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
  const signed = (
    saved.presets as {
      name: string;
      settings: { watermark: Record<string, unknown> };
    }[]
  ).find((preset) => preset.name === 'Signed');
  // The kept logo, not the photo's id.
  expect(signed?.settings.watermark).toMatchObject({
    picture: null,
    logo: { width: 200, height: 100 },
  });

  await call(page, 'close_photo', { photoId: logo });
  const made = await exportPhotos(page, {
    photoIds: [photo],
    preset: 'Signed',
  });
  const shot = await picture(page, made.bytes, 'image/png', [
    [0.1, 0.1],
    [0.4, 0.2],
    [0.1, 0.4],
    [0.9, 0.9],
  ]);
  // 200 × 100 of the 400 × 400 photo, at the top left, as when it was open.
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
    name: 'Harbour.webp',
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

test('sharpening for the screen, as the first presets have it, is in the file', async ({
  page,
}) => {
  await start(page);
  await openImage(page, roughPhoto(1200, 750));
  const made = (sharpen: 'none' | 'screen') =>
    exportPhotos(page, {
      settings: { format: 'png', fit: 'long', long: 800, sharpen },
    });
  const [plain, sharp] = [await made('none'), await made('screen')];
  expect(plain.bytes.equals(sharp.bytes)).toBe(false);
  // Every third pixel across a row: some of them moved, none far.
  const row = Array.from(
    { length: 200 },
    (_, i): Point => [(i * 3 + 0.5) / 800, 100.5 / 500],
  );
  const [one, two] = [
    await picture(page, plain.bytes, 'image/png', row),
    await picture(page, sharp.bytes, 'image/png', row),
  ];
  const off = one.pixels.map((pixel, i) =>
    Math.abs(pixel[0] - two.pixels[i][0]),
  );
  expect(off.filter(Boolean).length).toBeGreaterThan(10);
  expect(Math.max(...off)).toBeLessThan(80);
});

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

test('a TIFF in another color space keeps its bit depth, its profile and resolution in it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 40, 30, '#ff0000', 'Red');
  const adobe = spaceProfile('adobe-rgb')?.icc;
  if (!adobe) throw new Error('no Adobe RGB profile');
  for (const bits of [8, 16, 32] as const) {
    const made = await exportPhotos(page, {
      settings: { format: 'tiff', colorSpace: 'adobe-rgb', bits, ppi: 300 },
    });
    expect(made.mimeType).toBe('image/tiff');
    const bytes = new Uint8Array(made.bytes);
    const read = await decodeTiffFloat(bytes);
    expect(read.bits).toBe(bits);
    // At 32 bits, linear light in Adobe RGB's primaries.
    expect(Buffer.from(read.profile ?? [])).toEqual(
      Buffer.from(bits === 32 ? linearIccOf('adobe-rgb') : adobe),
    );
    expect(densityOf(bytes)).toBe(300);
    // sRGB red is (219, 0, 0) in Adobe RGB's numbers.
    const red = bits === 32 ? read.data[0] ** (256 / 563) : read.data[0];
    expect(Math.abs(red * 255 - 219)).toBeLessThanOrEqual(3);
    expect(read.data[1]).toBeLessThanOrEqual(0.01);
  }
});

test('photos come out at a bit depth; a format holding fewer says so', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 40, 30, '#ff0000', 'Red');
  const png = await exportPhotos(page, {
    settings: { format: 'png', bits: 16 },
  });
  expect((await decodePngFloat(new Uint8Array(png.bytes))).bits).toBe(16);
  expect(png.files[0].note).toBeUndefined();
  const tiff = await exportPhotos(page, {
    settings: { format: 'tiff', bits: 32 },
  });
  const float = await decodeTiffFloat(new Uint8Array(tiff.bytes));
  expect(float).toMatchObject({ bits: 32, linear: true });
  expect(float.data[0]).toBeCloseTo(1, 5);
  // Asked for more than the format holds: its most, and said.
  const wide = await exportPhotos(page, {
    settings: { format: 'png', bits: 32 },
  });
  expect((await decodePngFloat(new Uint8Array(wide.bytes))).bits).toBe(16);
  expect(wide.files[0].note).toContain(
    'PNG holds at most 16 bits a sample, so the output is 16-bit.',
  );
  const jpeg = await exportPhotos(page, {
    settings: { format: 'jpeg', bits: 16 },
  });
  expect(jpeg.mimeType).toBe('image/jpeg');
  expect(jpeg.files[0].note).toContain(
    'JPEG holds at most 8 bits a sample, so the output is 8-bit.',
  );
  // A preset keeps the depth.
  await call(page, 'export_presets', {
    action: 'save',
    name: 'Deep print',
    from: 'For print',
    settings: { ...SETTINGS, bits: 16 },
  });
  const kept = await exportPhotos(page, { preset: 'deep print' });
  expect(kept.mimeType).toBe('image/tiff');
  expect((await decodeTiffFloat(new Uint8Array(kept.bytes))).bits).toBe(16);
  expect(densityOf(new Uint8Array(kept.bytes))).toBe(300);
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
    ['Icon.png', 100, 50],
    ['Icon@2x.png', 200, 100],
    ['Icon@3x.png', 300, 150],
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
    ['Cards-Artboard 1@2x.webp', 600, 400],
    ['Cards-Artboard 2@2x.webp', 600, 400],
  ]);
});

/** A grainy photo as a JPEG, and the pixels it decodes to as a PNG. */
const twins = (page: Page) =>
  page.evaluate(async () => {
    const canvas = new OffscreenCanvas(480, 320);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    const image = context.createImageData(480, 320);
    let seed = 7;
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const grain = (seed % 90) - 45;
      const x = (i / 4) % 480;
      image.data.set([90 + x / 4 + grain, 120 + grain, 200 - x / 4, 255], i);
    }
    context.putImageData(image, 0, 0);
    const jpeg = await canvas.convertToBlob({
      type: 'image/jpeg',
      quality: 0.9,
    });
    context.drawImage(await createImageBitmap(jpeg), 0, 0);
    const png = await canvas.convertToBlob();
    const bytes = async (blob: Blob) => [
      ...new Uint8Array(await blob.arrayBuffer()),
    ];
    return { jpeg: await bytes(jpeg), png: await bytes(png) };
  });

/** How far apart two pictures are at most, on any channel of any pixel. */
const apart = (page: Page, files: string[], type: string) =>
  page.evaluate(
    async ({ files, type }) => {
      const pixels = await Promise.all(
        files.map(async (data) => {
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type }));
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no canvas');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      const [a, b] = pixels;
      if (a.length !== b.length) return Number.POSITIVE_INFINITY;
      let most = 0;
      for (let i = 0; i < a.length; i++) {
        most = Math.max(most, Math.abs(a[i] - b[i]));
      }
      return most;
    },
    { files, type },
  );

for (const [what, size] of [
  ['as large as it is', {}],
  ['smaller', { fit: 'long', long: 200 }],
] as const) {
  test(`a file is written once: a photo that came as a JPEG isn’t one again on its way to a PNG ${what}`, async ({
    page,
  }) => {
    await start(page);
    const { jpeg, png } = await twins(page);
    const files: string[] = [];
    for (const [data, type] of [
      [jpeg, 'jpeg'],
      [png, 'png'],
    ] as const) {
      const id = await openImage(page, {
        name: `twin.${type}`,
        mimeType: `image/${type}`,
        buffer: Buffer.from(data),
      });
      await addLayer(page, 'layer:adjust', { exposure: 12 }, null, id);
      const { bytes } = await exportPhotos(page, {
        photoIds: [id],
        settings: { format: 'png', ...size },
      });
      files.push(bytes.toString('base64'));
    }
    expect(await apart(page, files, 'image/png')).toBe(0);
  });
}
