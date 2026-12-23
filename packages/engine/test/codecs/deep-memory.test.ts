import { afterEach, describe, expect, it } from 'vitest';

import { type DeepFile, encodeDeepFile } from '../../src/codecs/deep-file';
import type { Deflater } from '../../src/codecs/deflate';
import { eachBand, type FloatRows } from '../../src/codecs/float-bands';
import { type Meter, memoryMeter } from '../../testing/memory';

/*
 * A deep file is written from bands of rows into Blobs (E-06): what is
 * held while it is written does not grow with the picture. Four times the
 * height, the same peak, and no array larger than a band. The limits are
 * lowered so a small picture reaches them. The deflate is a stand-in that
 * halves what it is given, the memory looked at as it is asked.
 */

const BAND = 2 * 1024 * 1024;
const LIMITS = { band: BAND, part: 1024 * 1024 };
const WIDTH = 256;

const FILES: DeepFile[] = [
  { type: 'image/png', bits: 16 },
  { type: 'image/tiff', bits: 16 },
  { type: 'image/tiff', bits: 32 },
  { type: 'image/x-exr', bits: 16 },
  { type: 'image/x-exr', bits: 32 },
];

let meter: Meter | null = null;
afterEach(() => {
  meter?.stop();
  meter = null;
});

/** A picture drawn as it is asked for, held by no one; every band looked at. */
const drawn = (height: number, look: () => Promise<void>): FloatRows => ({
  width: WIDTH,
  height,
  async rows(top, rows) {
    await look();
    const out = new Float32Array(WIDTH * rows * 4);
    for (let i = 0; i < out.length; i++) out[i] = ((top + i) % 251) / 251;
    return out;
  },
});

/** Deflates to half, after a look. */
function halving(look: () => Promise<void>): Deflater {
  const half = async (bytes: Uint8Array) => {
    await look();
    return new Uint8Array(Math.ceil(bytes.length / 2));
  };
  return {
    pack: half,
    open: () => ({
      push: half,
      finish: async () => new Uint8Array(4),
      abort: () => {},
    }),
  };
}

async function heldFor(file: DeepFile, height: number) {
  const watching = await memoryMeter();
  meter = watching;
  let turn = 0;
  // Every eighth: a collection each time would take minutes.
  const look = async () => {
    if (turn++ % 8 === 0) await watching.look();
  };
  const { blob } = await encodeDeepFile(
    drawn(height, watching.look),
    file,
    halving(look),
    'adobe-rgb',
    LIMITS,
  );
  const held = { peak: watching.peak(), largest: watching.largest() };
  watching.stop();
  return { ...held, size: blob.size };
}

describe('what a deep file’s writer holds', () => {
  for (const file of FILES) {
    it(`does not grow with the picture: ${file.type} at ${file.bits} bits`, async () => {
      const small = await heldFor(file, 4096);
      const tall = await heldFor(file, 4 * 4096);
      expect(tall.size).toBeGreaterThan(3 * small.size);
      expect(small.peak).toBeGreaterThan(BAND);
      expect(tall.peak).toBeLessThanOrEqual(small.peak * 1.1);
      expect(tall.largest).toBeLessThanOrEqual(BAND);
    }, 60_000);
  }

  it('has two bands out at most, however long the deflate takes', async () => {
    let read = 0;
    let done = 0;
    const waiting: (() => void)[] = [];
    const written = encodeDeepFile(
      {
        width: WIDTH,
        height: 4096,
        rows(_top, rows) {
          read++;
          // Opaque: the look for see-through pixels reads every band first.
          return new Float32Array(WIDTH * rows * 4).fill(1);
        },
      },
      { type: 'image/png', bits: 16 },
      {
        pack: async () => new Uint8Array(1),
        open: () => ({
          push: () =>
            new Promise((resolve) => {
              waiting.push(() => {
                done++;
                resolve(new Uint8Array(1));
              });
            }),
          finish: async () => new Uint8Array(1),
          abort: () => {},
        }),
      },
      'srgb',
      LIMITS,
    );
    const bands = (4096 * WIDTH * 16) / BAND;
    for (let k = 0; k < bands; k++) {
      await new Promise((resolve) => setTimeout(resolve, 2));
      expect(read - bands - done).toBeLessThanOrEqual(2);
      expect(waiting).toHaveLength(k + 1);
      waiting[k]();
    }
    await written;
    expect(read).toBe(2 * bands);
  });

  it('lets every stream go and reads no more when the deflate or a read fails', async () => {
    for (const fails of ['push', 'read'] as const) {
      let letGo = 0;
      let reading = 0;
      const written = encodeDeepFile(
        {
          width: WIDTH,
          height: 4096,
          async rows(top, rows) {
            reading++;
            await new Promise((resolve) => setTimeout(resolve, 1));
            reading--;
            if (fails === 'read' && top > 2000) throw new Error('No read.');
            return new Float32Array(WIDTH * rows * 4);
          },
        },
        { type: 'image/png', bits: 16 },
        {
          pack: async (bytes) => bytes,
          open: () => ({
            async push() {
              if (fails === 'push') throw new Error('No push.');
              return new Uint8Array(1);
            },
            finish: async () => new Uint8Array(1),
            abort: () => {
              letGo++;
            },
          }),
        },
        'srgb',
        LIMITS,
      );
      await expect(written).rejects.toThrow(`No ${fails}.`);
      expect([letGo, reading]).toEqual([1, 0]);
    }
  });
});

describe('bands of rows', () => {
  it('are whole strips, one at least, the last what is left', async () => {
    const seen: [number, number][] = [];
    const source = drawn(1000, async () => {});
    const work = async (_: Float32Array, top: number, rows: number) => {
      seen.push([top, rows]);
    };
    await eachBand(source, 16, { band: WIDTH * 16 * 100 }, work);
    expect(seen.slice(0, 2)).toEqual([
      [0, 96],
      [96, 96],
    ]);
    expect(seen.at(-1)).toEqual([960, 40]);
    seen.length = 0;
    // A strip past the limit goes alone.
    await eachBand(source, 600, { band: 1 }, work);
    expect(seen).toEqual([
      [0, 600],
      [600, 400],
    ]);
  });
});
