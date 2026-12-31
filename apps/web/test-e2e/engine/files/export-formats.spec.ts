import {
  decodeTiffFloat,
  densityOf,
  heifInfoOf,
  spaceProfile,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../../fixtures';
import {
  call,
  decode,
  near,
  newCanvas,
  openImage,
  standInAvifEncoder,
  start,
} from '../agent';

/*
 * Each format an export makes, opened again: its size, its colors in the
 * space it says, its bits, its resolution, and what it tells of the photo
 * and how it was taken: only what was asked for.
 */

type Settings = Record<string, unknown>;

const SETTINGS: Settings = {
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
  sharpen: 'none',
  sharpenAmount: null,
  metadata: null,
  place: null,
  watermark: null,
  noWatermark: null,
  names: null,
  start: null,
};

type Exported = { name: string; mimeType: string; bytes: Buffer };

async function exported(
  page: Page,
  photo: string,
  settings: Settings,
): Promise<Exported> {
  const result = await callTool(
    page,
    'export_photos',
    {
      photoIds: [photo],
      preset: null,
      settings: { ...SETTINGS, ...settings },
      save: null,
    },
    'ask',
  );
  if (result.isError) throw new Error(result.text);
  const [file] = result.content as unknown as {
    resource: { mimeType: string; blob: string };
  }[];
  const { name } = JSON.parse(result.text) as { name: string };
  return {
    name,
    mimeType: file.resource.mimeType,
    bytes: Buffer.from(file.resource.blob, 'base64'),
  };
}

const SERIAL = 'SN-0031337';

/** What a camera writes: itself, its lens and serial number, the exposure, and where it was. */
function cameraExif(): Buffer {
  const text = (value: string) => Buffer.from(`${value}\0`, 'latin1');
  const rational = (...pairs: [number, number][]) => {
    const out = Buffer.alloc(pairs.length * 8);
    for (const [i, [over, under]] of pairs.entries()) {
      out.writeUInt32LE(over, i * 8);
      out.writeUInt32LE(under, i * 8 + 4);
    }
    return out;
  };
  const u32 = (value: number) => {
    const out = Buffer.alloc(4);
    out.writeUInt32LE(value);
    return out;
  };
  type Entry = [tag: number, type: number, count: number, value: Buffer];
  /** A directory at `at`, its values that don't fit after it. */
  const directory = (at: number, entries: Entry[]) => {
    const head = Buffer.alloc(2 + entries.length * 12 + 4);
    head.writeUInt16LE(entries.length, 0);
    const after: Buffer[] = [];
    let next = at + head.length;
    for (const [i, [tag, type, count, value]] of entries.entries()) {
      const row = 2 + i * 12;
      head.writeUInt16LE(tag, row);
      head.writeUInt16LE(type, row + 2);
      head.writeUInt32LE(count, row + 4);
      if (value.length <= 4) value.copy(head, row + 8);
      else {
        head.writeUInt32LE(next, row + 8);
        const even = Buffer.concat([value, Buffer.alloc(value.length % 2)]);
        after.push(even);
        next += even.length;
      }
    }
    return Buffer.concat([head, ...after]);
  };
  const said = (value: string): [number, Buffer] => [
    value.length + 1,
    text(value),
  ];
  const shot: Entry[] = [
    [0x829a, 5, 1, rational([1, 250])],
    [0x829d, 5, 1, rational([28, 10])],
    [0x8827, 3, 1, u32(400)],
    [0x9003, 2, ...said('2026:09:29 18:35:12')],
    [0x920a, 5, 1, rational([35, 1])],
    [0xa431, 2, ...said(SERIAL)],
    [0xa434, 2, ...said('Lens Test 35mm')],
  ];
  const where: Entry[] = [
    [1, 2, 2, text('N')],
    [2, 5, 3, rational([37, 1], [30, 1], [0, 1])],
    [3, 2, 2, text('E')],
    [4, 5, 3, rational([127, 1], [15, 1], [0, 1])],
  ];
  const first = (shotAt: number, whereAt: number): Entry[] => [
    [0x010f, 2, ...said('Google')],
    [0x0110, 2, ...said('Pixel Test')],
    [0x8769, 4, 1, u32(shotAt)],
    [0x8825, 4, 1, u32(whereAt)],
  ];
  const shotAt = 8 + directory(8, first(0, 0)).length;
  const shotPart = directory(shotAt, shot);
  const whereAt = shotAt + shotPart.length;
  return Buffer.concat([
    Buffer.from('Exif\0\0II*\0\x08\0\0\0', 'latin1'),
    directory(8, first(shotAt, whereAt)),
    shotPart,
    directory(whereAt, where),
  ]);
}

/** A photo as a camera leaves it: 320 × 240, its left half orange, its right teal. */
async function cameraPhoto(page: Page) {
  const base64 = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(320, 240);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.fillStyle = '#e08030';
    context.fillRect(0, 0, 160, 240);
    context.fillStyle = '#208080';
    context.fillRect(160, 0, 160, 240);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 });
    let text = '';
    for (const byte of new Uint8Array(await blob.arrayBuffer())) {
      text += String.fromCharCode(byte);
    }
    return btoa(text);
  });
  const jpeg = Buffer.from(base64, 'base64');
  const exif = cameraExif();
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(exif.length + 2, 2);
  return {
    name: 'IMG_7001.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.concat([jpeg.subarray(0, 2), head, exif, jpeg.subarray(2)]),
  };
}

const isNear = (color: number[], to: number[], by: number) =>
  expect(near(color, to, by), `${color} is ${to}`).toBe(true);

const ORANGE = [224, 128, 48];
const TEAL = [32, 128, 128];

const EVERY = ['jpeg', 'png', 'webp', 'avif', 'tiff', 'pdf'] as const;

const MIME = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  tiff: 'image/tiff',
  pdf: 'application/pdf',
} as const;

const ENDING = {
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  tiff: 'tif',
  pdf: 'pdf',
} as const;

/** Two of the file's pixels, left and right, as its numbers say. */
async function twoPixels(page: Page, { bytes, mimeType }: Exported) {
  if (mimeType === 'image/tiff') {
    const { data, width, height } = await decodeTiffFloat(
      new Uint8Array(bytes),
    );
    const at = (x: number) => {
      const place = ((height >> 1) * width + x) * 4;
      return [...data.subarray(place, place + 3)].map((v) =>
        Math.round(v * 255),
      );
    };
    return { width, height, left: at(width >> 2), right: at(width - 9) };
  }
  const { width, height, pixels } = await decode(
    page,
    { base64: bytes.toString('base64'), mimeType },
    [
      [0.25, 0.5],
      [0.9, 0.5],
    ],
  );
  return { width, height, left: pixels[0], right: pixels[1] };
}

test('each format opens again at its size, with its colors', async ({
  page,
}) => {
  await standInAvifEncoder(page);
  await start(page);
  const photo = await openImage(page, await cameraPhoto(page));
  for (const format of EVERY) {
    const file = await exported(page, photo, {
      format,
      quality: 95,
      fit: 'long',
      long: 160,
    });
    expect(file.name, format).toBe(`IMG_7001.${ENDING[format]}`);
    expect(file.mimeType, format).toBe(MIME[format]);
    if (format === 'pdf') {
      const text = file.bytes.toString('latin1');
      expect(text.startsWith('%PDF')).toBe(true);
      expect(text).toContain('/Width 160');
      expect(text).toContain('/Height 120');
    } else if (format === 'avif') {
      // The encoder is stood in for: what it was given is in the file.
      expect(heifInfoOf(file.bytes)).toMatchObject({
        codec: 'av1',
        bits: 8,
        cicp: { primaries: 1, transfer: 13 },
      });
      const size = file.bytes.indexOf('ispe') + 8;
      expect(file.bytes.readUInt32BE(size)).toBe(160);
      expect(file.bytes.readUInt32BE(size + 4)).toBe(120);
      const coded = file.bytes.indexOf('coded') + 5;
      expect(file.bytes[coded]).toBe(95);
      isNear([...file.bytes.subarray(coded + 1, coded + 4)], ORANGE, 3);
    } else {
      const { width, height, left, right } = await twoPixels(page, file);
      expect([width, height], format).toEqual([160, 120]);
      isNear(left, ORANGE, 4);
      isNear(right, TEAL, 4);
    }
  }
});

test('a file says its color space, its bits and its resolution', async ({
  page,
}) => {
  await standInAvifEncoder(page);
  await start(page);
  // sRGB's red, which Adobe RGB and Display P3 say with other numbers.
  const photo = await newCanvas(page, 60, 40, '#ff0000', 'Red');
  const icc = spaceProfile('display-p3')?.icc;
  if (!icc) throw new Error('no profile');
  const profile = Buffer.from(icc);
  for (const format of ['jpeg', 'avif', 'tiff'] as const) {
    const { bytes } = await exported(page, photo, {
      format,
      quality: 100,
      colorSpace: 'display-p3',
      ppi: 240,
    });
    expect(bytes.includes(profile), format).toBe(true);
    if (format === 'avif') {
      const coded = bytes.indexOf('coded') + 5;
      isNear([...bytes.subarray(coded + 1, coded + 4)], [234, 51, 35], 2);
    } else expect(densityOf(new Uint8Array(bytes)), format).toBe(240);
  }
  // A PNG's profile is deflated in it; a browser that manages color shows the red.
  const png = await exported(page, photo, {
    format: 'png',
    colorSpace: 'display-p3',
    bits: 16,
    ppi: 240,
  });
  expect(png.bytes.toString('latin1')).toContain('iCCP');
  expect(png.bytes[24]).toBe(16);
  expect(densityOf(new Uint8Array(png.bytes))).toBe(240);
});

test('how and where it was taken goes in only where it is asked for; its serial number never', async ({
  page,
}) => {
  await standInAvifEncoder(page);
  await start(page);
  const photo = await openImage(page, await cameraPhoto(page));
  await call(page, 'set_metadata', {
    ids: [photo],
    rating: null,
    flag: null,
    label: null,
    keywords: null,
    addKeywords: null,
    removeKeywords: null,
    title: null,
    caption: 'The harbour',
    creator: 'Ana',
    copyright: '© Ana',
  });
  // Exif's directory of the place: its latitude, 37 and a half degrees.
  const degrees = Buffer.from([37, 0, 0, 0, 1, 0, 0, 0]);
  const degreesTurned = Buffer.from([0, 0, 0, 37, 0, 0, 0, 1]);
  const placed = (bytes: Buffer) =>
    bytes.includes(degrees) || bytes.includes(degreesTurned);
  for (const format of EVERY) {
    const text = async (settings: Settings) => {
      const { bytes } = await exported(page, photo, { format, ...settings });
      expect(bytes.includes(SERIAL), format).toBe(false);
      return { said: bytes.toString('utf8'), bytes };
    };
    const camera = await text({ metadata: 'camera', place: true });
    expect(camera.said, format).toContain('© Ana');
    expect(camera.said, format).toContain('The harbour');
    if (format === 'pdf') {
      // The document itself says it, after its last page.
      const end = camera.said.slice(camera.said.lastIndexOf('/Metadata'));
      expect(camera.said).toContain('/Type /Metadata');
      expect(end).toContain('/Author');
    } else {
      expect(camera.said, format).toContain('Pixel Test');
      expect(camera.said, format).toContain('Lens Test 35mm');
      expect(camera.said, format).toContain('2026:09:29 18:35:12');
      expect(placed(camera.bytes), format).toBe(true);
    }
    const hidden = await text({ metadata: 'camera' });
    expect(placed(hidden.bytes), format).toBe(false);
    const all = await text({ metadata: 'all' });
    expect(all.said, format).toContain('The harbour');
    expect(all.said, format).not.toContain('Pixel Test');
    expect(placed(all.bytes), format).toBe(false);
    const rights = await text({ metadata: 'copyright' });
    expect(rights.said, format).toContain('© Ana');
    expect(rights.said, format).not.toContain('The harbour');
    const none = await text({ metadata: 'none', place: true });
    expect(none.said, format).not.toContain('© Ana');
    expect(placed(none.bytes), format).toBe(false);
  }
});

test('an AVIF whose encoder can’t be loaded says so, and is made once it can', async ({
  page,
}) => {
  const asked = await standInAvifEncoder(page, { fail: true });
  await start(page);
  const photo = await newCanvas(page, 60, 40, '#ff0000', 'Red');
  await expect(exported(page, photo, { format: 'avif' })).rejects.toThrow(
    /AVIF encoder could not be loaded/,
  );
  expect(asked.times).toBeGreaterThan(0);
  await page
    .context()
    .unroute('https://cdn.jsdelivr.net/npm/@jsquash/avif@*/**');
  await standInAvifEncoder(page);
  const file = await exported(page, photo, { format: 'avif' });
  expect(file.mimeType).toBe('image/avif');
});
