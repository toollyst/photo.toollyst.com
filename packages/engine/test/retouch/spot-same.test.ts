import { describe, expect, it } from 'vitest';
import type { LevelPixels, Pixels } from '../../src/retouch/pixels';
import { dilate, SpotSearch, spotOffset } from '../../src/retouch/spot';
import * as before from './spot-oracle';

/*
 * The faster spot search (E-25) chooses the very place the search before it
 * chose (`spot-oracle.ts`), or none where it found none: with the picture
 * round the spot given whole, and with only the pixels it asks for (as the
 * GPU engine reads them for a large spot). A photo healed long ago looks as
 * it did.
 */

const randomOf = (seed: number) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 8) / 2 ** 24;
  };
};

type Point = [number, number];
type Size = { width: number; height: number; brush: number };

/** 1 within `radius` of the line from `a` to `b`. */
function lineHole({ width, height }: Size, radius: number, a: Point, b: Point) {
  const hole = new Uint8Array(width * height);
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const long = dx * dx + dy * dy;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const along = long
        ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / long))
        : 0;
      const from = Math.hypot(x - a[0] - along * dx, y - a[1] - along * dy);
      if (from < radius) hole[y * width + x] = 1;
    }
  }
  return hole;
}

const both = (a: Uint8Array, b: Uint8Array) => a.map((v, i) => v | b[i]);

/** Holes by name: a brush's own, and ones no brush draws. */
const HOLES: Record<string, (size: Size, random: () => number) => Uint8Array> =
  {
    ...Object.fromEntries(
      Object.entries({
        middle: [0.5, 0.5],
        left: [0.02, 0.5],
        right: [0.98, 0.45],
        top: [0.5, 0.02],
        bottom: [0.55, 0.98],
        'top left': [0.01, 0.01],
        'top right': [0.99, 0.02],
        'bottom left': [0.02, 0.97],
        'bottom right': [0.99, 0.99],
      }).map(([name, [x, y]]) => [
        `dot, ${name}`,
        (size: Size) => {
          const at: Point = [x * size.width, y * size.height];
          return lineHole(size, size.brush / 2, at, at);
        },
      ]),
    ),
    'level line': (size) =>
      lineHole(
        size,
        size.brush / 2,
        [0.1 * size.width, 0.5 * size.height],
        [0.9 * size.width, 0.5 * size.height],
      ),
    diagonal: (size) =>
      lineHole(size, size.brush / 2, [0, 0], [size.width, size.height]),
    // A soft edge reaches past the brush, and its faintest is left out.
    'soft edged': (size) =>
      lineHole(
        size,
        size.brush * 0.7,
        [0.4 * size.width, 0.45 * size.height],
        [0.5 * size.width, 0.5 * size.height],
      ),
    'two dots': (size) =>
      both(
        lineHole(
          size,
          size.brush / 2,
          [0.2 * size.width, 0.3 * size.height],
          [0.2 * size.width, 0.3 * size.height],
        ),
        lineHole(
          size,
          size.brush / 2,
          [0.75 * size.width, 0.7 * size.height],
          [0.75 * size.width, 0.7 * size.height],
        ),
      ),
    scattered: ({ width, height }, random) =>
      new Uint8Array(width * height).map(() => (random() < 0.02 ? 1 : 0)),
    none: ({ width, height }) => new Uint8Array(width * height),
    all: ({ width, height }) => new Uint8Array(width * height).fill(1),
    'all but one': ({ width, height }) =>
      new Uint8Array(width * height).fill(1).fill(0, 5, 6),
  };

/** Pictures by name: a level (0–255) a channel. */
const PICTURES: Record<
  string,
  (x: number, y: number, c: number, random: () => number) => number
> = {
  noise: (_x, _y, _c, random) => random() * 255,
  skin: (x, y, c, random) =>
    140 + 20 * Math.sin((x + 2 * y + 9 * c) / 13) + 4 * random(),
  stripes: (x) => (x % 6 < 3 ? 220 : 40),
  checks: (x, y) => (((x >> 2) + (y >> 2)) % 2 ? 200 : 50),
  sky: (_x, y, c) => 80 + y / 3 + 10 * c,
  'one color': () => 127.3,
  'far past white': (_x, _y, _c, random) => random() * 255 * 60,
  'below black': (_x, _y, _c, random) => random() * 300 - 150,
};

function pictureOf(
  { width, height }: Size,
  name: string,
  seed: number,
  { bytes = false, alpha = 255 } = {},
): Pixels | LevelPixels {
  const random = randomOf(seed);
  const count = width * height * 4;
  const color = PICTURES[name];
  const fill = <T extends Uint8ClampedArray | Float32Array>(data: T): T => {
    for (let i = 0; i < count; i++) {
      data[i] =
        i % 4 === 3
          ? alpha
          : color(
              (i >> 2) % width,
              Math.floor((i >> 2) / width),
              i % 4,
              random,
            );
    }
    return data;
  };
  return bytes
    ? { width, height, data: fill(new Uint8ClampedArray(count)) }
    : { width, height, data: fill(new Float32Array(count)) };
}

/** What the search finds given only the samples it asks for, as the GPU gives them; and how many it read. */
async function bySamples(
  { width, height, data }: Pixels | LevelPixels,
  hole: Uint8Array,
  brush: number,
) {
  const box = { x: 0, y: 0, width, height };
  const search = SpotSearch.of({ box, values: hole }, width, height, brush);
  if (!search) return { found: null, read: 0, most: 0 };
  const { samples, mostRead } = search;
  let read = 0;
  const found = await search.bySamples(async (places, count) => {
    read += count;
    const out = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const { dx, dy } = places[Math.floor(i / samples.length)];
      const at = samples[i % samples.length] + dy * width + dx;
      for (let c = 0; c < 4; c++) out[i * 4 + c] = data[at * 4 + c];
    }
    return out;
  });
  return { found, read, most: mostRead };
}

/** Holds both ways to the search as it was; what it found. */
async function hold(
  size: Size,
  hole: Uint8Array,
  picture: Pixels | LevelPixels,
  name: string,
) {
  const want = before.spotOffset(picture, hole, size.brush);
  expect(spotOffset(picture, hole, size.brush), name).toEqual(want);
  const { found, read, most } = await bySamples(picture, hole, size.brush);
  expect(found, `${name}, by its samples`).toEqual(want);
  expect(read, name).toBeLessThanOrEqual(most);
  return want;
}

/**
 * Brushes 1, 6, 20 and 40 % of the shorter side; one so large that not
 * every pixel is compared; and one whose ring is wider than the picture.
 */
const SIZES: Size[] = [
  { width: 160, height: 120, brush: 1.2 },
  { width: 160, height: 120, brush: 7.2 },
  { width: 150, height: 170, brush: 30 },
  { width: 170, height: 130, brush: 52 },
  { width: 480, height: 320, brush: 104 },
  { width: 33, height: 200, brush: 120 },
];

describe('the spot search', () => {
  it.each(SIZES)(
    'chooses the place it always chose, in every kind of hole: $width × $height, $brush px',
    async (size) => {
      const random = randomOf(3);
      let found = 0;
      for (const [name, holeOf] of Object.entries(HOLES)) {
        const hole = holeOf(size, random);
        for (const picture of ['noise', 'skin', 'one color']) {
          const drawn = pictureOf(size, picture, 5);
          if (await hold(size, hole, drawn, `${name}, ${picture}`)) found++;
        }
      }
      if (size.width > 33) expect(found).toBeGreaterThan(9);
    },
    60_000,
  );

  it('chooses it in every kind of picture, of floats and of bytes', async () => {
    const size = { width: 170, height: 150, brush: 16 };
    const at: Point = [90.3, 71.6];
    const hole = lineHole(size, size.brush / 2, at, at);
    for (const name of Object.keys(PICTURES)) {
      for (const how of [{}, { bytes: true }, { alpha: 0 }]) {
        const picture = pictureOf(size, name, 9, how);
        const said = `${name} ${JSON.stringify(how)}`;
        expect(await hold(size, hole, picture, said), said).not.toBeNull();
      }
    }
  });

  it('chooses it where a level is no number, or endless', async () => {
    const size = { width: 170, height: 150, brush: 16 };
    const hole = lineHole(size, size.brush / 2, [60, 70], [80, 75]);
    for (const odd of [Number.NaN, Number.POSITIVE_INFINITY]) {
      for (const every of [40_000, 1111, 7]) {
        const picture = pictureOf(size, 'noise', 13);
        for (let i = 2; i < picture.data.length; i += every) {
          picture.data[i] = odd;
        }
        await hold(size, hole, picture, `${odd}, one in ${every}`);
      }
    }
  });

  it('chooses it in twenty pictures of other grain', async () => {
    const size = { width: 190, height: 160, brush: 11 };
    const places = new Set<string>();
    for (let seed = 1; seed <= 20; seed++) {
      const random = randomOf(seed * 77);
      const at: Point = [random() * size.width, random() * size.height];
      const hole = lineHole(size, size.brush / 2, at, at);
      const picture = pictureOf(size, seed % 2 ? 'noise' : 'skin', seed);
      places.add(
        JSON.stringify(await hold(size, hole, picture, `seed ${seed}`)),
      );
    }
    expect(places.size).toBeGreaterThan(15);
  });

  it('finds nothing where there is nothing to find, and then reads nothing', async () => {
    const size = { width: 100, height: 80, brush: 44 };
    const picture = pictureOf(size, 'noise', 1);
    const random = randomOf(1);
    for (const name of ['none', 'all', 'all but one', 'dot, middle']) {
      const hole = HOLES[name](size, random);
      expect(await hold(size, hole, picture, name), name).toBeNull();
      expect((await bySamples(picture, hole, size.brush)).read, name).toBe(0);
    }
  });
});

describe('a mask grown', () => {
  it('is what it was, byte for byte', () => {
    const random = randomOf(21);
    for (const size of SIZES) {
      for (const [name, holeOf] of Object.entries(HOLES)) {
        const mask = holeOf(size, random);
        const { width, height } = size;
        for (const radius of [0, 1, 3, 17, Math.max(width, height) + 5]) {
          const want = before.dilate(mask, width, height, radius);
          const same = dilate(mask, width, height, radius).every(
            (v, i) => v === want[i],
          );
          expect(same, `${name} by ${radius}`).toBe(true);
        }
      }
    }
  });
});
