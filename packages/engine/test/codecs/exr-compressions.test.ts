import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { halfOf } from '../../src/codecs/exr';
import { decodeExr } from '../../src/codecs/exr-read';
import {
  B44,
  B44A,
  exrPart,
  exrParts,
  NONE,
  PIZ,
  type Plane,
  PXR24,
  pxr24Float,
  RLE,
  ZIP,
  ZIPS,
} from './exr-files';

/*
 * OpenEXR's other compressions, tiles and parts (docs/high-bit-pipeline.md,
 * P2): files made here by the spec and OpenEXR's own compressors
 * (`exr-files.ts`), read back sample for sample, and read by macOS's own
 * reader (OpenEXR's library) when this machine has it, so the files made
 * here are the real thing.
 */

/** Half's value of a number. */
function asHalf(value: number): number {
  const h = halfOf(value);
  const sign = h & 0x8000 ? -1 : 1;
  const exponent = (h >> 10) & 31;
  const mantissa = h & 1023;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 31) return mantissa ? Number.NaN : sign * Infinity;
  return sign * (1 + mantissa / 1024) * 2 ** (exponent - 15);
}

/** Anything but smooth: flat runs, waves, noise, light past 1 and below 0. */
function wave(x: number, y: number, c: number) {
  if (x < 6) return 0.25;
  const noise = Math.sin((x * 12.9898 + y * 78.233 + c * 37.719) * 43758.5453);
  return Math.sin(x * 0.7 + y * 1.3 + c) * 2 + 0.5 + (noise % 1) * 0.3;
}

const rgb = (type: 1 | 2, alpha = false): Plane[] => [
  { name: 'R', type, value: (x, y) => wave(x, y, 0) },
  { name: 'G', type, value: (x, y) => wave(x, y, 1) },
  { name: 'B', type, value: (x, y) => wave(x, y, 2) },
  ...(alpha
    ? [
        {
          name: 'A',
          type,
          value: (x: number, y: number) => 0.2 + ((x + y) % 9) / 10,
        },
      ]
    : []),
];

/** What the file holds for a plane's sample, after its pixel type (and PXR24's 24 bits). */
const stored = (plane: Plane, value: number, compression: number) =>
  plane.type === 1
    ? asHalf(value)
    : compression === PXR24
      ? pxr24Float(value)
      : Math.fround(value);

/** Every sample of the picture equals what the file holds (straight again where alpha). */
function expectExact(
  read: Awaited<ReturnType<typeof decodeExr>>,
  planes: Plane[],
  width: number,
  height: number,
  compression: number,
) {
  const [r, g, b] = ['R', 'G', 'B'].map(
    (name) => planes.find((p) => p.name === name) as Plane,
  );
  const a = planes.find((p) => p.name === 'A');
  expect([read.width, read.height]).toEqual([width, height]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const alpha = a ? stored(a, a.value(x, y), compression) : 1;
      expect(read.data[p + 3]).toBe(Math.fround(alpha));
      [r, g, b].forEach((plane, c) => {
        const want = stored(plane, plane.value(x, y), compression);
        const got = read.data[p + c] * (alpha === 1 ? 1 : alpha);
        expect(Math.abs(got - want)).toBeLessThanOrEqual(
          alpha === 1 ? 0 : Math.abs(want) * 1e-6,
        );
      });
    }
  }
}

describe('OpenEXR compressions', () => {
  for (const [name, compression] of [
    ['PIZ', PIZ],
    ['PXR24', PXR24],
    ['RLE', RLE],
  ] as const) {
    for (const type of [1, 2] as const) {
      for (const alpha of [false, true]) {
        it(`reads ${name} exactly (${type === 1 ? 'half' : 'float'}${alpha ? ', alpha' : ''})`, async () => {
          // Odd sizes: blocks cut short at the bottom, odd wavelet edges.
          const [width, height] = [53, 71];
          const planes = rgb(type, alpha);
          const read = await decodeExr(
            exrPart({ planes, width, height, compression }),
          );
          expect(read.bits).toBe(type === 1 ? 16 : 32);
          expectExact(read, planes, width, height, compression);
        });
      }
    }
  }

  it('reads PIZ with many values (the wide wavelet), long codes, and a channel it passes over', async () => {
    // Float noise: over 2¹⁴ different words, so the 16-bit wavelet; a few
    // rare words among many of one, so Huffman codes longer than 14 bits.
    const [width, height] = [300, 40];
    const planes: Plane[] = [
      ...rgb(2),
      { name: 'Z', type: 0, value: (x, y) => (x * 7919 + y * 104729) >>> 0 },
      {
        name: 'mask',
        type: 1,
        value: (x, y) => ((x * 31 + y * 17) % 97 === 0 ? (x % 50) / 7 : 0),
      },
    ];
    const read = await decodeExr(
      exrPart({ planes, width, height, compression: PIZ }),
    );
    expectExact(read, planes, width, height, PIZ);
  });

  it('reads PXR24 of UINT and half channels exactly, floats to their 24 bits', async () => {
    const [width, height] = [37, 21];
    const planes: Plane[] = [
      ...rgb(2),
      { name: 'id', type: 0, value: (x, y) => (x * 2654435761 + y) >>> 0 },
    ];
    const read = await decodeExr(
      exrPart({ planes, width, height, compression: PXR24 }),
    );
    expectExact(read, planes, width, height, PXR24);
    // 24 bits: not the float itself.
    expect(read.data[(3 * width + 20) * 4]).not.toBe(
      Math.fround(wave(20, 3, 0)),
    );
  });

  for (const [name, compression] of [
    ['B44', B44],
    ['B44A', B44A],
  ] as const) {
    it(`reads ${name}: half within its steps, floats exactly, perceptually linear channels back from their logs`, async () => {
      const [width, height] = [45, 38];
      // Smooth, as B44's steps between neighbours keep it; macOS's reader
      // holds it to sharper pictures below.
      const smooth = (c: number) => (x: number, y: number) =>
        0.5 + c + x * 0.03 - y * 0.01;
      const planes: Plane[] = [
        { name: 'R', type: 1, value: smooth(0) },
        { name: 'G', type: 2, value: (x, y) => wave(x, y, 1) },
        { name: 'B', type: 1, value: smooth(1), linear: true },
        // Flat: B44A's 3-byte blocks.
        { name: 'A', type: 1, value: (x) => (x < 20 ? 1 : 0.5) },
      ];
      const read = await decodeExr(
        exrPart({ planes, width, height, compression }),
      );
      expect([read.width, read.height]).toEqual([width, height]);
      let worst = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const p = (y * width + x) * 4;
          const a = x < 20 ? 1 : 0.5;
          expect(read.data[p + 3]).toBe(a);
          // Floats kept as they are.
          expect(read.data[p + 1] * a).toBeCloseTo(
            Math.fround(wave(x, y, 1)),
            5,
          );
          for (const c of [0, 2]) {
            const want = planes[c].value(x, y);
            const got = read.data[p + c] * a;
            worst = Math.max(worst, Math.abs(got - want) / Math.abs(want));
          }
        }
      }
      // Lossy, but close: B44 keeps 6 bits of steps between neighbours.
      expect(worst).toBeLessThan(0.01);
    });
  }
});

describe('OpenEXR tiles and parts', () => {
  for (const [name, compression] of [
    ['none', NONE],
    ['ZIP', ZIP],
    ['ZIPS', ZIPS],
    ['PIZ', PIZ],
  ] as const) {
    it(`reads a tiled file, edge tiles cut short (${name})`, async () => {
      const [width, height] = [70, 45];
      const planes = rgb(1, true);
      const read = await decodeExr(
        exrPart({
          planes,
          width,
          height,
          compression,
          tiles: { width: 32, height: 16 },
          origin: [-3, 7],
        }),
      );
      expectExact(read, planes, width, height, compression);
      expect(read.skipped).toBeUndefined();
    });
  }

  it('reads the full-size level of a mipmapped tiled file', async () => {
    const [width, height] = [40, 24];
    const planes = rgb(2);
    const read = await decodeExr(
      exrPart({
        planes,
        width,
        height,
        compression: ZIP,
        tiles: { width: 16, height: 16, mipmap: true },
      }),
    );
    expectExact(read, planes, width, height, ZIP);
  });

  it('reads the first picture of several parts, and says the rest did not come in', async () => {
    const [width, height] = [30, 20];
    const beauty = rgb(1, true);
    const read = await decodeExr(
      exrParts([
        // Depth alone: no colors to show.
        {
          name: 'depth',
          planes: [{ name: 'Z', type: 2, value: (x) => x }],
          width,
          height,
          compression: ZIP,
        },
        {
          name: 'beauty',
          planes: beauty,
          width,
          height,
          compression: PIZ,
          tiles: { width: 16, height: 8 },
        },
        {
          name: 'other',
          planes: rgb(2),
          width: 5,
          height: 5,
          compression: NONE,
        },
      ]),
    );
    expectExact(read, beauty, width, height, PIZ);
    expect(read.skipped).toEqual([
      'the file’s other parts (only its first picture came in)',
    ]);
    // One part alone: nothing to say.
    const one = await decodeExr(
      exrParts([
        { name: 'only', planes: beauty, width, height, compression: RLE },
      ]),
    );
    expectExact(one, beauty, width, height, RLE);
    expect(one.skipped).toBeUndefined();
  });

  it('says what it can’t read: OpenEXR 3.4’s compressions, deep parts, a part of no colors', async () => {
    const plain = exrPart({
      planes: rgb(1),
      width: 4,
      height: 4,
      compression: NONE,
    });
    const htj2k = plain.slice();
    const at =
      new TextDecoder('latin1')
        .decode(htj2k)
        .indexOf('compression\0compression\0') + 28;
    htj2k[at] = 10;
    await expect(decodeExr(htj2k)).rejects.toThrow('HTJ2K256');
    await expect(
      decodeExr(
        exrParts([
          {
            name: 'deep',
            type: 'deepscanline',
            planes: rgb(1),
            width: 4,
            height: 4,
            compression: NONE,
          },
        ]),
      ),
    ).rejects.toThrow('deep');
    await expect(
      decodeExr(
        exrParts([
          {
            name: 'depth',
            planes: [{ name: 'Z', type: 2, value: () => 1 }],
            width: 4,
            height: 4,
            compression: NONE,
          },
        ]),
      ),
    ).rejects.toThrow('no colors');
    const deep = plain.slice();
    deep[5] |= 0x08;
    await expect(decodeExr(deep)).rejects.toThrow('deep');
  });
});

/** macOS's own image tool, when this machine has it. */
const sips = (() => {
  try {
    execFileSync('sips', ['--help'], { stdio: 'ignore' });
    return 'sips';
  } catch {
    return null;
  }
})();

describe.skipIf(!sips)('OpenEXR files made here, as macOS reads them', () => {
  // macOS reads a file made here and writes it as ZIP, which is read back
  // here. Its reader has faults of its own, so they aren't its cases:
  // PXR24's floats don't add up each pixel's difference (each pixel comes
  // out as its difference alone; halves do), and B44A gives 0 for its flat
  // 3-byte blocks and for some 14-byte blocks it reads right as B44.
  const ramp = (c: number) => (x: number, y: number) =>
    0.3 + c + Math.sin(x * 0.4 + y * 0.3) * 0.2 + x * 0.01;
  const cases: [string, Parameters<typeof exrPart>[0]][] = [
    ['PIZ half', { planes: rgb(1), width: 53, height: 71, compression: PIZ }],
    [
      'PIZ float, a UINT channel',
      {
        planes: [
          ...rgb(2),
          { name: 'Z', type: 0, value: (x, y) => (x * 7919 + y) >>> 0 },
        ],
        width: 300,
        height: 40,
        compression: PIZ,
      },
    ],
    [
      'PXR24 half',
      { planes: rgb(1), width: 37, height: 21, compression: PXR24 },
    ],
    ['B44', { planes: rgb(1), width: 45, height: 38, compression: B44 }],
    [
      'B44, perceptually linear',
      {
        planes: ['R', 'G', 'B'].map((name, c) => ({
          name,
          type: 1 as const,
          value: ramp(c),
          linear: true,
        })),
        width: 45,
        height: 38,
        compression: B44,
      },
    ],
    [
      'tiled PIZ',
      {
        planes: rgb(1),
        width: 70,
        height: 45,
        compression: PIZ,
        tiles: { width: 32, height: 16 },
      },
    ],
  ];
  for (const [name, options] of cases) {
    it(`agrees with macOS: ${name}`, async () => {
      const file = exrPart(options);
      const folder = mkdtempSync(join(tmpdir(), 'exr-made-'));
      try {
        const from = join(folder, 'in.exr');
        const to = join(folder, 'out.exr');
        writeFileSync(from, file);
        execFileSync(
          sips as string,
          ['-s', 'format', 'exr', from, '--out', to],
          {
            stdio: 'ignore',
          },
        );
        const theirs = await decodeExr(readFileSync(to));
        const ours = await decodeExr(file);
        expect([theirs.width, theirs.height]).toEqual([
          ours.width,
          ours.height,
        ]);
        let worst = 0;
        let at = -1;
        for (let i = 0; i < ours.data.length; i++) {
          if (i % 4 === 3) continue;
          const apart =
            Math.abs(theirs.data[i] - ours.data[i]) /
            Math.max(1, Math.abs(ours.data[i]));
          if (apart > worst) {
            worst = apart;
            at = i;
          }
        }
        expect(
          worst,
          `at ${at}: ${theirs.data[at]} vs ${ours.data[at]}`,
        ).toBeLessThan(1e-3);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  }
});
