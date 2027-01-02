import { describe, expect, it } from 'vitest';
import { psdColorReader, psdFacts } from '../../src/codecs/psd-colors';
import {
  eachPsdLayer,
  readPsdBytes,
  readPsdComposite,
} from '../../src/codecs/psd-float';
import { writeIcc } from '../../src/color/icc-file';
import { CMYK_DEFAULT, cmykProfile } from '../../src/color/ink';
import { RGB_SPACES } from '../../src/color/profiles';
import { rgbOfLab } from '../../src/core/color/color-space';
import { psdFile } from './psd-made';

/*
 * Every color mode a Photoshop file can be in, read as it shows: the files
 * are written by hand in `psd-made.ts`, as the format's document has them.
 */

const at = (...values: number[]) => values.map((v) => () => v);

/** The first pixel of a file's own picture in the working space, 0–255. */
const shown = async (spec: Parameters<typeof psdFile>[0]) => [
  ...readPsdBytes(await psdFile(spec)).data.slice(0, 4),
];

const SMALL = { width: 2, height: 1, depth: 8 } as const;

/** Resource 1077: a color space, four numbers, how solid, what it is (2 a spot ink). */
const inksOf = (...inks: [number, number[], number][]) => [
  ...[0, 0, 0, 1],
  ...inks.flatMap(([space, color, kind]) => [
    ...[0, space],
    ...color.flatMap((v) => [(v >> 8) & 255, v & 255]),
    ...[0, 100, kind],
  ]),
];

const near = (got: readonly number[], want: readonly number[], by = 1) =>
  got.forEach((v, i) => {
    expect(Math.abs(v - want[i])).toBeLessThanOrEqual(by);
  });

describe('a Photoshop file’s color mode', () => {
  it('bitmap: a bit a pixel, set for black, rows padded to a byte', async () => {
    const bytes = await psdFile({
      width: 10,
      height: 2,
      depth: 1,
      mode: 0,
      composite: [(x, y) => +((x + y) % 2 === 0)],
    });
    const { data } = readPsdBytes(bytes);
    for (let p = 0; p < 20; p++) {
      const black = ((p % 10) + Math.floor(p / 10)) % 2 === 0;
      expect([...data.slice(p * 4, p * 4 + 4)]).toEqual(
        black ? [0, 0, 0, 255] : [255, 255, 255, 255],
      );
    }
  });

  it('indexed: its palette, one color of it clear', async () => {
    const palette = new Uint8Array(768);
    palette.set([10, 200], 0);
    palette.set([20, 100], 256);
    palette.set([30, 50], 512);
    const { data } = readPsdBytes(
      await psdFile({
        ...SMALL,
        mode: 2,
        composite: [(x) => x],
        palette,
        resources: { 1047: [0, 1] },
      }),
    );
    expect([...data.slice(0, 4)]).toEqual([10, 20, 30, 255]);
    expect(data[7]).toBe(0);
  });

  it('CMYK: kept as the ink left out, through its profile or the default press', async () => {
    const paper = await shown({
      ...SMALL,
      mode: 4,
      composite: at(255, 255, 255, 255),
    });
    near(paper, [255, 255, 255, 255]);
    const cyan = { ...SMALL, mode: 4, composite: at(0, 255, 255, 255) };
    const [r, g, b] = await shown(cyan);
    expect(r).toBeLessThan(60);
    expect(b).toBeGreaterThan(g);
    const other = writeIcc(
      cmykProfile({ ...CMYK_DEFAULT, totalLimit: 200, dotGain: 35 }).spec,
    );
    const own = await shown({
      ...cyan,
      composite: at(128, 128, 255, 255),
      icc: other,
    });
    const press = await shown({ ...cyan, composite: at(128, 128, 255, 255) });
    expect(own).not.toEqual(press);
  });

  it.each([
    [8, [0.5 * 255, 128 + 40, 128 - 30]],
    [16, [0.5 * 65535, (128 + 40) * 256, (128 - 30) * 256]],
  ] as const)(
    'Lab at %i bits: lightness, and two axes from the middle',
    async (depth, color) => {
      const stored = color.map(Math.round);
      const got = await shown({
        ...SMALL,
        depth,
        mode: 9,
        composite: at(...stored),
      });
      near(got, [...rgbOfLab(50, 40, -30), 255]);
    },
  );

  it('duotone reads as its gray', async () => {
    expect(await shown({ ...SMALL, mode: 8, composite: at(90) })).toEqual([
      90, 90, 90, 255,
    ]);
  });

  it('multichannel: each channel its own ink, laid over paper', async () => {
    // RGB inks: a red one full on, a blue one half.
    const spec = {
      ...SMALL,
      mode: 7,
      composite: at(0, 128),
      resources: {
        1077: inksOf([0, [65535, 0, 0, 0], 2], [0, [0, 0, 65535, 0], 2]),
      },
    };
    near(await shown(spec), [128, 0, 0, 255]);
  });

  it('spot inks past the colors are laid over them, and plain alphas are not', async () => {
    const spec = {
      ...SMALL,
      mode: 3,
      composite: at(200, 200, 200, 0, 0),
      resources: {
        1077: inksOf([0, [65535, 0, 0, 0], 2], [0, [0, 65535, 0, 0], 0]),
      },
    };
    near(await shown(spec), [200, 0, 0, 255]);
  });

  it('names and inks listed with the transparency first are counted from the end', async () => {
    const spec = {
      ...SMALL,
      mode: 3,
      // Half clear, its color over white; then the spot, left out.
      composite: at(228, 128, 128, 128, 0),
      after: 'Mt16',
      resources: {
        1077: inksOf([0, [0, 0, 0, 0], 0], [0, [65535, 65535, 0, 0], 2]),
      },
    };
    near(await shown(spec), [201, 1, 0, 128], 2);
  });

  it('bytes a band at a time are the whole picture’s', async () => {
    const bytes = await psdFile({
      width: 700,
      height: 9000,
      depth: 8,
      mode: 1,
      composite: [(x, y) => (x * 7 + y * 13) & 255],
      rle: true,
    });
    const whole = readPsdComposite(bytes).data;
    const { data } = readPsdBytes(bytes);
    let off = 0;
    for (let i = 0; i < data.length; i++) {
      if (data[i] !== Math.round(whole[i] * 255)) off++;
    }
    expect(off).toBe(0);
  });
});

describe('a Photoshop file’s layers', () => {
  it('come one at a time, in the file’s mode', async () => {
    const box = { top: 0, left: 0, bottom: 1, right: 2 };
    const bytes = await psdFile({
      ...SMALL,
      mode: 9,
      composite: at(255, 128, 128),
      layers: [
        {
          name: 'Lab',
          box,
          channels: [
            { id: -1, compression: 0, values: () => 255 },
            ...at(128, 168, 98).map((values, id) => ({
              id,
              compression: 1,
              values,
            })),
          ],
        },
      ],
    });
    const layers = [];
    for await (const layer of eachPsdLayer(bytes)) layers.push(layer);
    expect(layers).toHaveLength(1);
    const data = layers[0].picture?.data ?? [];
    near(
      [...data.slice(0, 3)].map((v) => v * 255),
      rgbOfLab((128 / 255) * 100, 40, -30),
    );
  });
});

describe('what a Photoshop file says of itself', () => {
  const plain = { ...SMALL, mode: 3, composite: at(1, 2, 3) };

  it('whether its colors are for the library or for us', async () => {
    const wide = writeIcc(RGB_SPACES['display-p3']);
    const facts = async (spec: Partial<Parameters<typeof psdFile>[0]>) =>
      psdFacts(await psdFile({ ...plain, ...spec }));
    expect(await facts({})).toEqual({
      depth: 8,
      layered: false,
      pictured: true,
      ownColors: false,
      libraryMode: 3,
    });
    expect(await facts({ icc: wide })).toMatchObject({ ownColors: true });
    // Deep gray and RGB keep the profile for later.
    expect(await facts({ icc: wide, depth: 16 })).toMatchObject({
      ownColors: false,
    });
    expect(await facts({ mode: 9 })).toMatchObject({
      ownColors: true,
      libraryMode: 3,
    });
    expect(await facts({ mode: 8, composite: at(0) })).toMatchObject({
      libraryMode: 1,
    });
    expect(await facts({ resources: { 1057: [0, 0, 0, 1, 0] } })).toMatchObject(
      { pictured: false },
    );
    expect(psdFacts(Uint8Array.of(1, 2, 3))).toBeNull();
  });

  it('how the colors it names show', async () => {
    expect(psdColorReader(await psdFile(plain))).toBeNull();
    const wide = psdColorReader(
      await psdFile({ ...plain, icc: writeIcc(RGB_SPACES['display-p3']) }),
    );
    // Display P3's red is past sRGB's.
    expect(wide?.([1, 0, 0])[0]).toBeGreaterThan(1.05);
    const ink = psdColorReader(
      await psdFile({ ...SMALL, mode: 4, composite: at(255, 255, 255, 255) }),
    );
    near(ink?.([0, 0, 0, 0]) ?? [], [1, 1, 1], 0.01);
    expect(ink?.([0.2, 0.4, 0.6])).toEqual([0.2, 0.4, 0.6]);
  });
});
