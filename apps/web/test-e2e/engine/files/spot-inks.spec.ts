import { inflateSync } from 'node:zlib';
import { readPsdPlanes } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import { addLayer, box, call, exported, newCanvas, start } from '../agent';

/*
 * Spot colors: swatches printed with an ink of their own are on plates of
 * their own in a PDF, by name and by how much of them there is, whether
 * they are drawn as vectors or are part of a picture.
 */

const RED = '#c8102f';

/** A swatch of an ink; its id. */
async function ink(page: Page, swatch: Record<string, unknown>) {
  const { id } = await call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'set',
    id: null,
    name: null,
    swatch,
    style: null,
    to: null,
  });
  return id as string;
}

const wear = (page: Page, id: string, layers: string[]) =>
  call(page, 'swatches', {
    photoId: null,
    kind: 'swatch',
    action: 'apply',
    id,
    name: null,
    swatch: null,
    style: null,
    to: { layers },
  });

const overprint = (page: Page, id: string) =>
  call(page, 'layer', {
    photoId: null,
    id,
    action: 'overprint',
    with: null,
    name: null,
  });

const rect = async (
  page: Page,
  at: [number, number, number, number],
  values: Record<string, unknown> = {},
) => {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#000000',
    placement: box(...at),
    ...values,
  });
  return stepId as string;
};

/** A PDF's objects, by number: what each says, and its stream. */
function objects(file: Buffer) {
  const text = file.toString('latin1');
  const found = new Map<number, { says: string; stream: Buffer | null }>();
  for (const match of text.matchAll(/(\d+) 0 obj\n/g)) {
    const start = match.index + match[0].length;
    const end = text.indexOf('endobj', start);
    const body = text.slice(start, end);
    const at = body.indexOf('stream\n');
    const length = Number(/\/Length (\d+)/.exec(body)?.[1] ?? 0);
    found.set(Number(match[1]), {
      says: at < 0 ? body : body.slice(0, at),
      stream:
        at < 0 ? null : file.subarray(start + at + 7, start + at + 7 + length),
    });
  }
  return found;
}

/** The pictures of an ink in the file: how large each is, and how much of it (0–255) is in its middle. */
function inkPictures(file: Buffer, name: string) {
  const all = objects(file);
  const [space] =
    [...all].find(([, { says }]) =>
      says.startsWith(`[/Separation /${name} `),
    ) ?? [];
  return [...all.values()].flatMap(({ says, stream }) => {
    if (!stream || !says.includes(`/ColorSpace ${space} 0 R`)) return [];
    const [width, height] = ['Width', 'Height'].map((key) =>
      Number(new RegExp(`/${key} (\\d+)`).exec(says)?.[1]),
    );
    const amounts = inflateSync(stream);
    return [
      {
        width,
        height,
        middle: amounts[Math.floor(height / 2) * width + Math.floor(width / 2)],
      },
    ];
  });
}

const pdf = async (page: Page, format: 'pdf' | 'pdfx' = 'pdf') =>
  (await exported(page, { format })).bytes;

test('a spot color is on a plate of its own, by its name and how much of it', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300);
  const whole = await ink(page, {
    color: RED,
    ink: { name: 'Brand Red', cmyk: [0, 100, 80, 10] },
  });
  const half = await ink(page, { ink: { name: 'Brand Red', tint: 50 } });
  const first = await rect(page, [0.1, 0.1, 0.3, 0.3]);
  const second = await rect(page, [0.5, 0.1, 0.3, 0.3]);
  const third = await rect(page, [0.1, 0.5, 0.3, 0.3], { fill: RED });
  await wear(page, whole, [first]);
  await wear(page, half, [second]);
  for (const format of ['pdf', 'pdfx'] as const) {
    const text = (await pdf(page, format)).toString('latin1');
    expect(text).toContain(
      '[/Separation /Brand#20Red /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 0.8 0.1] /N 1 >>]',
    );
    expect(text).toContain('/Ink0 cs 1 scn');
    expect(text).toContain('/Ink0 cs 0.5 scn');
    // One that only looks like it is mixed from the four.
    expect(text.match(/0\.784 0\.063 0\.184 (rg|sc)/g)).toHaveLength(1);
    expect(text).not.toContain('/OP true');
  }
  expect(
    await platesAt(page, [
      { x: 0.2, y: 0.2 },
      { x: 0.6, y: 0.2 },
      { x: 0.2, y: 0.6 },
    ]),
  ).toEqual([[1], [0.5], [0]]);
  await overprint(page, first);
  expect((await pdf(page)).toString('latin1')).toContain('/OP true /op true');
  expect(third).toBeTruthy();
});

test('an ink in what goes in as a picture is on its plate too, and not in the picture', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 300);
  const whole = await ink(page, { color: RED, ink: { name: 'Red' } });
  const pale = await ink(page, { ink: { name: 'Red', tint: 40 } });
  const first = await rect(page, [0.1, 0.1, 0.3, 0.3]);
  const second = await rect(page, [0.5, 0.1, 0.3, 0.3]);
  await wear(page, whole, [first]);
  await wear(page, pale, [second]);
  // Over everything: what is under it is one picture.
  await addLayer(page, 'layer:vignette', { amount: -5 });
  const file = await pdf(page);
  const [plate, ...more] = inkPictures(file, 'Red');
  expect(more).toHaveLength(0);
  // From the left of one to the right of the other.
  expect(plate.width).toBeGreaterThanOrEqual(280);
  expect(plate.width).toBeLessThan(300);
  // Between them, no ink.
  expect(plate.middle).toBe(0);
});

const colors = (page: Page, change: Record<string, unknown>) =>
  call(page, 'color_settings', {
    photoId: null,
    reset: null,
    cmyk: null,
    intent: null,
    blackPoint: null,
    proof: null,
    ...change,
  });

/** A 400 × 300 design: blue, on it a rect of Red, one of Red over the blue, and black on Red. */
async function design(page: Page) {
  await start(page);
  await newCanvas(page, 400, 300);
  await rect(page, [0, 0, 1, 0.5], { fill: '#2040c0' });
  const red = await ink(page, {
    color: RED,
    ink: { name: 'Brand Red', cmyk: [0, 100, 80, 10] },
  });
  const cut = await rect(page, [0.1, 0.1, 0.2, 0.3]);
  const laid = await rect(page, [0.5, 0.1, 0.2, 0.3]);
  await wear(page, red, [cut, laid]);
  await overprint(page, laid);
  const plain = await rect(page, [0.1, 0.6, 0.8, 0.3]);
  await wear(page, red, [plain]);
  await rect(page, [0.4, 0.65, 0.2, 0.2], { fill: '#000000' });
}

/** Places of it, in its pixels: in each rect, and on the blue. */
const PLACES = {
  cut: [80, 75],
  laid: [240, 75],
  blue: [160, 75],
  plain: [60, 225],
  black: [200, 225],
  paper: [20, 225],
} as const;
type Place = keyof typeof PLACES;

/** A CMYK TIFF's samples at a place, how many there are, and what its channels past the four are named. */
function tiff(file: Buffer) {
  const u16 = (at: number) => file.readUInt16LE(at);
  const u32 = (at: number) => file.readUInt32LE(at);
  const directory = u32(4);
  const entry = (tag: number) => {
    for (let k = 0; k < u16(directory); k++) {
      const at = directory + 2 + k * 12;
      if (u16(at) !== tag) continue;
      const size = { 3: 2, 4: 4, 7: 1 }[u16(at + 2)] ?? 4;
      const count = u32(at + 4);
      const from = count * size > 4 ? u32(at + 8) : at + 8;
      return {
        count,
        from,
        at: (i: number) => (size === 2 ? u16 : u32)(from + i * size),
      };
    }
    return null;
  };
  const block = entry(34377);
  return {
    samples: entry(277)?.at(0),
    extra: entry(338)?.at(0),
    names: block
      ? file.subarray(block.from, block.from + block.count).toString('latin1')
      : '',
  };
}

/** How much (0–1) of each ink `sample` says there is at places (0–1), in their order. */
async function platesAt(page: Page, points: { x: number; y: number }[]) {
  const { samples } = await call(page, 'sample', {
    photoId: null,
    points,
    size: null,
    region: null,
    upTo: null,
  });
  return (samples as { spot?: Record<string, number> }[]).map(({ spot }) =>
    spot ? Object.values(spot).map((percent) => percent / 100) : null,
  );
}

test('flat files for a press have a plate of each ink, by its name', async ({
  page,
}) => {
  await design(page);
  const made = tiff((await exported(page, { format: 'cmyk' })).bytes);
  expect(made.samples).toBe(5);
  expect(made.extra).toBe(0);
  expect(made.names).toContain('\tBrand Red');
  const flat = (await exported(page, { format: 'pdfx1a' })).bytes;
  const text = flat.toString('latin1');
  expect(text).toContain(
    '[/DeviceN [/Cyan /Magenta /Yellow /Black /Brand#20Red] /DeviceCMYK ',
  );
  const picture = [...objects(flat).values()].find(({ says }) =>
    says.includes('/Subtype /Image'),
  );
  const samples = inflateSync(picture?.stream ?? Buffer.alloc(0));
  const inks = (place: Place) => {
    const [x, y] = PLACES[place];
    const at = (y * 400 + x) * 5;
    return [...samples.subarray(at, at + 5)];
  };
  // Cut out of the blue, it is only its own ink; laid over it, both.
  // White is a level of ink at most, as the press's tables round it.
  const only = (place: Place, spot: number) => {
    const [c, m, y, k, own] = inks(place);
    expect(Math.max(c, m, y, k)).toBeLessThanOrEqual(1);
    expect(own).toBe(spot);
  };
  only('cut', 255);
  expect(inks('blue')[4]).toBe(0);
  expect(inks('blue')[0]).toBeGreaterThan(150);
  expect(inks('laid')).toEqual([...inks('blue').slice(0, 4), 255]);
  only('plain', 255);
  only('paper', 0);
  expect(inks('black')[4]).toBe(0);
  // The plates seen beforehand are the file's.
  const places = Object.keys(PLACES) as Place[];
  const seen = await platesAt(
    page,
    places.map((place) => ({
      x: PLACES[place][0] / 400,
      y: PLACES[place][1] / 300,
    })),
  );
  expect(seen).toEqual(places.map((place) => [inks(place)[4] / 255]));

  // Black over it leaves it there, all of it on the black plate.
  await colors(page, { overprintBlack: true });
  const over = (await exported(page, { format: 'pdfx1a' })).bytes;
  const again = inflateSync(
    [...objects(over).values()].find(({ says }) =>
      says.includes('/Subtype /Image'),
    )?.stream ?? Buffer.alloc(0),
  );
  const [x, y] = PLACES.black;
  const at = (y * 400 + x) * 5;
  const [c, m, yellow, k, own] = again.subarray(at, at + 5);
  expect(Math.max(c, m, yellow)).toBeLessThanOrEqual(1);
  expect([k, own]).toEqual([255, 255]);
  expect((await pdf(page)).toString('latin1')).toContain('/Separation /Black ');
});

test('a Photoshop file keeps them as spot channels, out of its layers', async ({
  page,
}) => {
  await design(page);
  const { bytes } = await exported(page, { format: 'psd' });
  expect(bytes.readUInt16BE(12)).toBe(4);
  const at = bytes.indexOf(Buffer.from([0x38, 0x42, 0x49, 0x4d, 0x04, 0x35]));
  // The whole picture is white where it is, and the blue it is laid over.
  const planes = readPsdPlanes(bytes);
  const shown = (place: Place) => {
    const [x, y] = PLACES[place];
    return planes?.color.map((plane) => plane[y * 400 + x]);
  };
  expect(shown('plain')).toEqual([255, 255, 255]);
  expect(shown('cut')).toEqual([255, 255, 255]);
  expect(shown('laid')).toEqual(shown('blue'));
  // Version 1, then the channel: CMYK, the ink it lacks, and that it is a spot.
  expect([...bytes.subarray(at + 12, at + 12 + 17)]).toEqual([
    0, 0, 0, 1, 0, 2, 255, 255, 0, 0, 51, 51, 230, 102, 0, 0, 2,
  ]);
});

test('inks and what they meet go into each other by the trap asked', async ({
  page,
}) => {
  await design(page);
  const before = await pdf(page);
  expect(inkPictures(before, 'Brand#20Red')).toEqual([]);
  // At 72 pixels an inch, 1 mm is 2.8 pixels.
  await colors(page, { trap: 1 });
  const file = await pdf(page);
  const [trap] = inkPictures(file, 'Brand#20Red');
  // Red is lighter than the blue it is cut out of and the black on it: it
  // goes 2 whole pixels into both. What is laid over the blue has no gap.
  expect(trap).toMatchObject({ width: 202, height: 227, middle: 0 });
});

test('without a spot color the file is as it was', async ({ page }) => {
  await start(page);
  await newCanvas(page, 200, 200);
  await rect(page, [0.1, 0.1, 0.3, 0.3], { fill: RED });
  const text = (await pdf(page)).toString('latin1');
  expect(text).not.toContain('Separation');
  expect(text).toContain('0.784 0.063 0.184 rg');
});
