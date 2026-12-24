import { crc32 } from 'node:zlib';

import {
  containerDescription,
  type GainMapNumbers,
  gainMapAvif,
  gainMapJpeg,
  gainMapXmp,
  ISO_MARK,
  joined,
  jpegSegment,
  latin1,
  RGB_SPACES,
  sdrLight,
  withIcc,
  writeIcc,
  XMP_MARK,
} from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, type TestFile, test } from '../fixtures';
import {
  addLayer,
  call,
  decode,
  exported,
  openImage,
  pasteFile,
  start,
} from './agent';
import {
  encoded,
  jpegBytes,
  jpegFile,
  lightPictureOf,
  linear,
  pixelAt,
} from './light';

/*
 * Files with a gain map (E-09), as phones and Lightroom write them: they
 * open with their light past white, and everywhere white is the end of it
 * (an 8-bit file, a picture for an agent) as their one SDR picture. The
 * files are made here: a front picture that is not ours (its bright light
 * pressed as Reinhard does), and its gain map told each way a file may.
 */

const WIDTH = 96;
const HEIGHT = 64;
/** Steps of light, wide enough that a JPEG's own noise stays out of their middles. */
const STEP = 16;
const LIGHTS = [0.1, 0.4, 1, 2, 3, 5];
const lightAt = (x: number) => LIGHTS[Math.floor(x / STEP)];
/** Another maker's SDR picture of a light. */
const frontOf = (light: number) => (light * (1 + light / 25)) / (1 + light);

const OFFSET = 1 / 64;
const three = (v: number): [number, number, number] => [v, v, v];
const numbers: GainMapNumbers = {
  baseHeadroom: 0,
  alternateHeadroom: Math.log2(5),
  min: three(0),
  max: three(2.5),
  gamma: three(1),
  baseOffset: three(OFFSET),
  alternateOffset: three(OFFSET),
  baseColors: true,
};
const gainAt = (x: number) => {
  const light = lightAt(x);
  return Math.log2((light + OFFSET) / (frontOf(light) + OFFSET)) / 2.5;
};
type Rgb = [number, number, number];
const gray = (v: number): Rgb => three(Math.round(255 * v));

async function pictures(page: Page) {
  const base = await jpegBytes(page, WIDTH, HEIGHT, (x) =>
    gray(encoded(frontOf(lightAt(x)))),
  );
  const gain = await jpegBytes(page, WIDTH, HEIGHT, (x) => gray(gainAt(x)));
  return { base, gain };
}

const xmp = (text: string) =>
  jpegSegment(0xe1, latin1(XMP_MARK), new TextEncoder().encode(text));
const after = (jpeg: Uint8Array, ...segments: Uint8Array[]) =>
  joined([jpeg.subarray(0, 2), ...segments, jpeg.subarray(2)]);

/** The middles of the steps, in one row. */
const middles = LIGHTS.map((light, k) => ({ light, x: k * STEP + STEP / 2 }));

/** The photo's light is the file's, past white too, within `within`. */
async function expectLight(page: Page, photo: string, within = 0.04) {
  const picture = await lightPictureOf(page, photo);
  for (const { light, x } of middles) {
    const [r] = pixelAt(picture, x, HEIGHT / 2);
    expect(Math.abs(r / light - 1), `light ${light}`).toBeLessThan(within);
  }
}

/** Its 8-bit file is the SDR picture: white 237, the light past it told apart, none blown to white. */
async function expectSdr(page: Page, photo: string) {
  const file = await exported(page, { photoId: photo, bits: 8 });
  const { pixels } = await decode(
    page,
    file,
    middles.map(({ x }) => [x / WIDTH, 0.5]),
  );
  const levels = pixels.map(([r]) => r);
  for (const [k, { light }] of middles.entries()) {
    const want = 255 * encoded(sdrLight(light));
    expect(Math.abs(levels[k] - want), `light ${light}`).toBeLessThanOrEqual(4);
  }
  // Past white: brighter still, and not white.
  expect(levels[3]).toBeGreaterThan(levels[2]);
  expect(levels.at(-1)).toBeLessThan(255);
}

test('a JPEG’s gain map is read by ISO’s marks, by Ultra HDR’s, or both, and the photo is one SDR picture where white is the end', async ({
  page,
}) => {
  await start(page);
  const { base, gain } = await pictures(page);
  const both = gainMapJpeg(base, gain, numbers);
  // ISO's marks alone (Ultra HDR's made another's), and Ultra HDR's alone,
  // without MPF: found by the length its list says.
  const isoOnly = Uint8Array.from(
    Buffer.from(
      Buffer.from(both)
        .toString('latin1')
        .replaceAll('hdr-gain-map', 'not-gain-map'),
      'latin1',
    ),
  );
  const xmpGain = after(gain, xmp(gainMapXmp(numbers)));
  const xmpOnly = joined([
    after(
      base,
      xmp(
        `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${containerDescription(xmpGain.length)}</rdf:RDF></x:xmpmeta>`,
      ),
    ),
    xmpGain,
  ]);
  const files: [string, Uint8Array][] = [
    ['both.jpg', both],
    ['iso.jpg', isoOnly],
    ['ultra-hdr.jpg', xmpOnly],
  ];
  for (const [name, bytes] of files) {
    const photo = await openImage(page, jpegFile(name, bytes));
    await expectLight(page, photo);
    await expectSdr(page, photo);
  }
});

test('a gain map whose marks are broken, or of a version not known, leaves the front picture, with nothing said wrong', async ({
  page,
}) => {
  await start(page);
  const { base, gain } = await pictures(page);
  const alone = await openImage(page, jpegFile('alone.jpg', base));
  const want = await lightPictureOf(page, alone);
  const good = gainMapJpeg(base, gain, numbers);
  // The version, both marks' numbers.
  const text = new TextDecoder('latin1').decode(good);
  const iso = text.lastIndexOf(ISO_MARK) + ISO_MARK.length;
  const newer = good.slice();
  newer[iso + 1] = 9;
  const max = text.indexOf('GainMapMax="') + 'GainMapMax="'.length;
  newer.set(latin1('x'), max);
  // The gain map itself is no picture.
  const holed = good.slice();
  holed.fill(0, holed.length - 600, holed.length - 40);
  holed[text.lastIndexOf('\xff\xd8') + 0] = 0;
  for (const [name, bytes] of [
    ['newer.jpg', newer],
    ['cut.jpg', good.subarray(0, good.length - 700)],
    ['holed.jpg', holed],
  ] as const) {
    const photo = await openImage(page, jpegFile(name, bytes));
    expect(Array.from((await lightPictureOf(page, photo)).data), name).toEqual(
      Array.from(want.data),
    );
  }
});

test('a phone’s picture on its side in Display P3: its light where the picture has it, its colors as without the gain map', async ({
  page,
}) => {
  await start(page);
  // As the sensor lay: a bright corner at the stored picture's top left.
  const bright = (x: number, y: number) => x < 32 && y < 32;
  const color: Rgb = [170, 60, 40];
  const base = await jpegBytes(page, WIDTH, HEIGHT, (x, y) =>
    bright(x, y) ? [235, 235, 235] : color,
  );
  const gain = await jpegBytes(page, WIDTH, HEIGHT, (x, y) =>
    bright(x, y) ? [204, 204, 204] : [0, 0, 0],
  );
  const exif = new DataView(new ArrayBuffer(26));
  exif.setUint16(0, 0x4d4d);
  exif.setUint16(2, 42);
  exif.setUint32(4, 8);
  exif.setUint16(8, 1);
  exif.setUint16(10, 0x0112);
  exif.setUint16(12, 3);
  exif.setUint32(14, 1);
  // Turned a quarter clockwise to be seen.
  exif.setUint16(18, 6);
  const p3 = withIcc(
    after(
      base,
      jpegSegment(0xe1, latin1('Exif\0\0'), new Uint8Array(exif.buffer)),
    ) as Uint8Array<ArrayBuffer>,
    'image/jpeg',
    writeIcc(RGB_SPACES['display-p3']),
    'Display P3',
  );
  // Three channels, each its own: gains are of P3's light.
  const own: GainMapNumbers = {
    ...numbers,
    max: [2.5, 2, 1.5],
    baseOffset: three(0),
    alternateOffset: three(0),
  };
  const plain = await openImage(page, jpegFile('plain.jpg', p3));
  const photo = await openImage(
    page,
    jpegFile('phone.jpg', gainMapJpeg(p3, gain, own)),
  );
  const without = await lightPictureOf(page, plain);
  const picture = await lightPictureOf(page, photo);
  expect([picture.width, picture.height]).toEqual([HEIGHT, WIDTH]);
  // The corner is now at the top right.
  const [r, g, b] = pixelAt(picture, HEIGHT - 16, 16);
  const white = linear(235 / 255);
  // P3's light times each channel's gain, as sRGB's.
  const lit = own.max.map((max) => white * 2 ** (max * 0.8));
  const srgb = [
    1.2249 * lit[0] - 0.2247 * lit[1],
    -0.042 * lit[0] + 1.0419 * lit[1],
    -0.0197 * lit[0] - 0.0786 * lit[1] + 1.0979 * lit[2],
  ];
  for (const [c, v] of [r, g, b].entries()) {
    expect(Math.abs(v / srgb[c] - 1), `channel ${c}`).toBeLessThan(0.03);
  }
  for (const [x, y] of [
    [16, 16],
    [16, 80],
    [48, 80],
  ]) {
    expect(pixelAt(picture, x, y)).toEqual(pixelAt(without, x, y));
  }
});

/** jSquash's libavif stood in for: an AVIF opens as the numbers its picture's data are (JSON), at the depth asked. */
async function standInAvif(page: Page) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/@jsquash/avif@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  return {
    decode(bytes, depth) {
      const text = new TextDecoder('latin1').decode(bytes);
      const id = bytes[text.indexOf('pitm') + 9];
      const { width, height, levels } = JSON.parse(text.match(new RegExp('\\\\{"id":' + id + '.*?\\\\}'))[0]);
      const most = 2 ** depth - 1;
      const data = new Uint16Array(width * height * 4);
      for (let p = 0; p < width * height; p++) {
        const v = Math.round(levels[Math.floor((p % width) * levels.length / width)] * most);
        data.set([v, v, v, most], p * 4);
      }
      return { width, height, data };
    },
  };
}`,
      }),
    );
}

const word = (v: number) => Uint8Array.of(v >>> 24, v >>> 16, v >>> 8, v);
const box = (type: string, ...parts: Uint8Array[]) =>
  joined([
    word(parts.reduce((sum, part) => sum + part.length, 8)),
    latin1(type),
    ...parts,
  ]);

/** An AVIF of 10 bits as an encoder writes one, its picture's data the numbers `standInAvif` gives. */
function avif(picture: object, width: number, height: number, turn = 0) {
  const data = latin1(JSON.stringify(picture));
  const meta = (at: number) =>
    box(
      'meta',
      word(0),
      box('hdlr', word(0), word(0), latin1('pict'), new Uint8Array(13)),
      box('pitm', word(0), Uint8Array.of(0, 1)),
      box(
        'iloc',
        word(0),
        Uint8Array.of(0x44, 0, 0, 1, 0, 1, 0, 0, 0, 1),
        word(at),
        word(data.length),
      ),
      box(
        'iinf',
        word(0),
        Uint8Array.of(0, 1),
        box(
          'infe',
          word(0x02000000),
          Uint8Array.of(0, 1, 0, 0),
          latin1('av01Color\0'),
        ),
      ),
      box(
        'iprp',
        box(
          'ipco',
          box('ispe', word(0), word(width), word(height)),
          box('pixi', word(0), Uint8Array.of(3, 10, 10, 10)),
          box('av1C', Uint8Array.of(0x81, 0x20, 0x40, 0)),
          box('irot', Uint8Array.of(turn)),
        ),
        box('ipma', word(0), word(1), Uint8Array.of(0, 1, 4, 1, 2, 0x83, 0x84)),
      ),
    );
  const brands = box('ftyp', latin1('avif'), word(0), latin1('avifmif1miaf'));
  return joined([
    brands,
    meta(brands.length + meta(0).length + 8),
    box('mdat', data),
  ]);
}

const avifFile = (name: string, bytes: Uint8Array): TestFile => ({
  name,
  mimeType: 'image/avif',
  buffer: Buffer.from(bytes),
});

test('an AVIF’s gain map: a smaller one, turned with the picture; one with an HDR picture in front opens as that', async ({
  page,
}) => {
  await standInAvif(page);
  await start(page);
  const front = LIGHTS.map((light) => encoded(frontOf(light)));
  const gains = middles.map(({ x }) => gainAt(x));
  const colors = { primaries: 1, transfer: 13 };
  const base = avif({ id: 1, width: 96, height: 64, levels: front }, 96, 64, 2);
  // A third of the size, its steps at the same places.
  const gain = avif({ id: 3, width: 48, height: 32, levels: gains }, 48, 32, 2);
  const photo = await openImage(
    page,
    avifFile('sdr-first.avif', gainMapAvif(base, gain, numbers, colors)),
  );
  // Upside down: the brightest first.
  const picture = await lightPictureOf(page, photo);
  for (const { light, x } of middles) {
    const [r] = pixelAt(picture, WIDTH - 1 - x, 5);
    expect(Math.abs(r / light - 1), `light ${light}`).toBeLessThan(0.03);
  }
  const hdr = gainMapAvif(
    base,
    gain,
    { ...numbers, baseHeadroom: 3, alternateHeadroom: 0 },
    colors,
  );
  const other = await lightPictureOf(
    page,
    await openImage(page, avifFile('hdr-first.avif', hdr)),
  );
  expect(Math.max(...Array.from(other.data))).toBeLessThanOrEqual(1);
  expect(pixelAt(other, WIDTH - 1 - 40, 5)[0]).toBeCloseTo(frontOf(1), 2);
});

/** A ZIP of stored files with `from` made `to` (as long) in the file that has it, its checksum too. */
function zipWith(zip: Buffer, from: string, to: string): Buffer {
  const out = Buffer.from(zip);
  const found = out.indexOf(from);
  expect(found).toBeGreaterThan(0);
  out.write(to, found, 'latin1');
  let at = 0;
  while (at + 30 < found) {
    const start =
      at + 30 + out.readUInt16LE(at + 26) + out.readUInt16LE(at + 28);
    const end = start + out.readUInt32LE(at + 18);
    if (found < end) {
      const was = Buffer.from(out.subarray(at + 14, at + 18));
      const now = Buffer.alloc(4);
      now.writeUInt32LE(crc32(out.subarray(start, end)));
      // In its own header, and in the list at the end.
      now.copy(out, at + 14);
      now.copy(out, out.lastIndexOf(was));
      break;
    }
    at = end;
  }
  return out;
}

test.describe('with a project file', () => {
  // The app opens one only where its files fit: not in the memory a
  // private window has on a small machine.
  test.use({ diskProfile: true });

  test('a copy, a project file and a merged layer keep the light; a project from before reads the front picture', async ({
    page,
  }) => {
    await start(page);
    const { base, gain } = await pictures(page);
    const photo = await openImage(
      page,
      jpegFile('light.jpg', gainMapJpeg(base, gain, numbers)),
    );
    const { photoId: copy } = await call(page, 'duplicate_photo', {
      photoId: photo,
    });
    await expectLight(page, copy as string);
    await expectSdr(page, copy as string);

    const project = await exported(page, { photoId: photo, format: 'project' });
    const again = await pasteFile(page, {
      name: 'light.toollyst',
      mimeType: project.mimeType,
      buffer: project.bytes,
    });
    await expectLight(page, again);
    await expectSdr(page, again);
    // As one written before the light was read: it says nothing of it.
    const old = await pasteFile(page, {
      name: 'old.toollyst',
      mimeType: project.mimeType,
      buffer: zipWith(project.bytes, '"hdr":true', '"hrd":true'),
    });
    const picture = await lightPictureOf(page, old);
    for (const { light, x } of middles) {
      const [r] = pixelAt(picture, x, 32);
      expect(Math.abs(r / frontOf(light) - 1)).toBeLessThan(0.04);
    }
  });
});

test('white laid on an HDR photo is 237 as its own white is; a photo made brighter by hand is cut at white', async ({
  page,
}) => {
  await start(page);
  const { base, gain } = await pictures(page);
  const photo = await openImage(
    page,
    jpegFile('light.jpg', gainMapJpeg(base, gain, numbers)),
  );
  const shape = {
    fill: '#ffffff',
    strokeWidth: 0,
    placement: { x: 0, y: 0, width: 1, height: 0.3, rotation: 0 },
  };
  await addLayer(page, 'layer:shape', shape, null, photo);
  const file = await exported(page, { photoId: photo, bits: 8 });
  const { pixels } = await decode(page, file, [
    [0.5, 0.1],
    [40 / 96, 0.8],
  ]);
  for (const [r, g, b] of pixels) {
    for (const v of [r, g, b]) expect(Math.abs(v - 237)).toBeLessThanOrEqual(2);
  }

  const plain = await openImage(page, jpegFile('plain.jpg', base));
  await addLayer(page, 'layer:exposure', { exposure: 2 }, null, plain);
  const lit = await exported(page, { photoId: plain, bits: 8 });
  const { pixels: cut } = await decode(page, lit, [[88 / 96, 0.5]]);
  expect(cut[0].slice(0, 3)).toEqual([255, 255, 255]);
});
