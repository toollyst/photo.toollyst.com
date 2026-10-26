import { describe, expect, it } from 'vitest';

import {
  type FloatPicture,
  linearOf,
  linearSrgbIcc,
  sample16,
} from '../../src/codecs/float-picture';
import {
  eachImageRow,
  layoutOf,
  resourceBlocks,
  withPsdChannels,
} from '../../src/codecs/psd-channels';
import { deepenPsd as deepFile } from '../../src/codecs/psd-deep';
import { encodePsd as psdFile } from '../../src/codecs/psd-file';
import {
  readPsdComposite,
  readPsdLayers,
  readPsdProfile,
} from '../../src/codecs/psd-float';

/** `encodePsd`'s file as bytes (it is a Blob of its parts). */
const encodePsd = async (...args: Parameters<typeof psdFile>) =>
  new Uint8Array(await (await psdFile(...args)).arrayBuffer());

/** `deepenPsd`'s file as bytes. */
const deepenPsd = async (...args: Parameters<typeof deepFile>) =>
  new Uint8Array(await (await deepFile(...args)).arrayBuffer());

/*
 * The app's Photoshop file made 16 or 32 bits deep from the one written
 * at 8 (`deepenPsd`), read back by our own reader (`readPsdLayers`,
 * `readPsdComposite`, which read deep files since P2): every layer's
 * samples from its floats, bit for bit at 32 (linear light, as Photoshop
 * keeps them) and within half a step at 16; a layer with no floats given
 * keeps its 8-bit levels exactly; names, places and everything else of
 * each record byte for byte; the file's own image and alpha channels.
 */

/** A picture of uneven floats (no 8-bit level), see-through where asked. */
function picture(
  width: number,
  height: number,
  seed: number,
  see = false,
): FloatPicture {
  const data = new Float32Array(width * height * 4);
  let s = seed;
  for (let i = 0; i < data.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = s / 2 ** 32;
    data[i] = i % 4 === 3 ? (see ? (i % 12 === 3 ? 1 : v) : 1) : v;
  }
  return { width, height, data };
}

const bitsOf = (v: number) => new Uint32Array(Float32Array.of(v).buffer)[0];

const document = picture(24, 16, 3);
const sky = picture(10, 6, 5, true);
const plain = picture(8, 8, 7, true);

/** The 8-bit file: a background, a layer with an id, one without, a saved selection. */
async function eightBit(big = false) {
  const file = await encodePsd(document, {
    depth: 8,
    big,
    layers: [
      { name: 'Background', picture: document, left: 0, top: 0, id: 1 },
      {
        name: 'Sky ☀ 하늘',
        picture: sky,
        left: 12,
        top: -2,
        opacity: 0.5,
        blend: 'scrn',
        hidden: true,
        clipping: true,
        id: 9,
      },
      { name: 'No id', picture: plain, left: 2, top: 3 },
    ],
  });
  return withPsdChannels(file, [
    {
      name: 'Left',
      data: Uint8Array.from({ length: 24 * 16 }, (_, p) =>
        p % 24 < 12 ? 255 : 0,
      ),
    },
  ]);
}

const alpha = Float32Array.from({ length: 24 * 16 }, (_, p) => (p % 37) / 36.5);
const layers = new Map([
  [1, { picture: document, left: 0, top: 0 }],
  [9, { picture: sky, left: 12, top: -2 }],
]);

/** Each record's bytes from its blend mode to the end of its extra data. */
function recordRests(bytes: Uint8Array): string[] {
  const layout = layoutOf(bytes);
  if (!layout?.layerInfo) throw new Error('No layers.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = layout.layerInfo[0];
  const count = Math.abs(view.getInt16(at));
  at += 2;
  const rests: string[] = [];
  for (let k = 0; k < count; k++) {
    at += 18 + view.getUint16(at + 16) * (layout.big ? 10 : 6);
    const end = at + 16 + view.getUint32(at + 12);
    rests.push(Array.from(bytes.subarray(at, end)).join(','));
    at = end;
  }
  return rests;
}

describe('a Photoshop file made deeper', () => {
  for (const big of [false, true]) {
    it(`32 bits${big ? ' (PSB)' : ''}: every float of a layer given bit for bit, as linear light`, async () => {
      const source = await eightBit(big);
      const deep = await deepenPsd(source, {
        depth: 32,
        layers,
        composite: document,
        alphas: [alpha],
      });
      const layout = layoutOf(deep);
      expect(layout?.depth).toBe(32);
      expect(layout?.big).toBe(big);
      expect(readPsdProfile(deep)).toEqual(linearSrgbIcc());
      const read = await readPsdLayers(deep);
      expect(read.map((l) => [l.name, l.left, l.top])).toEqual([
        ['Background', 0, 0],
        ['Sky ☀ 하늘', 12, -2],
        ['No id', 2, 3],
      ]);
      for (const [k, given] of [document, sky].entries()) {
        const got = read[k].picture?.data ?? new Float32Array();
        expect(got.length).toBe(given.data.length);
        for (let i = 0; i < got.length; i++) {
          const v = given.data[i];
          const want = i % 4 === 3 ? v : linearOf(v);
          expect(bitsOf(got[i])).toBe(bitsOf(want));
        }
      }
      // Everything a record says, as it was.
      expect(recordRests(deep)).toEqual(recordRests(source));
    });
  }

  it('16 bits: every sample within half a step, light past white cut to white', async () => {
    const bright = picture(10, 6, 5, true);
    bright.data[0] = 1.75;
    bright.data[1] = -0.25;
    const deep = await deepenPsd(await eightBit(), {
      depth: 16,
      layers: new Map([
        [1, { picture: document, left: 0, top: 0 }],
        [9, { picture: bright, left: 12, top: -2 }],
      ]),
      composite: document,
    });
    expect(layoutOf(deep)?.depth).toBe(16);
    // sRGB at 16 bits: no profile, as a file without one means.
    expect(readPsdProfile(deep)).toBeUndefined();
    const read = await readPsdLayers(deep);
    for (const [k, given] of [document, bright].entries()) {
      const got = read[k].picture?.data ?? new Float32Array();
      for (let i = 0; i < got.length; i++) {
        const v = Math.min(1, Math.max(0, given.data[i]));
        expect(Math.abs(got[i] - v)).toBeLessThanOrEqual(0.5 / 65535 + 1e-9);
      }
    }
    expect(read[1].picture?.data[0]).toBe(1);
    expect(read[1].picture?.data[1]).toBe(0);
  });

  it('keeps the 8-bit levels of a layer it has no floats for, never rounded again', async () => {
    const source = await eightBit();
    const levels = (await readPsdLayers(source))[2].picture?.data ?? [];
    for (const depth of [16, 32] as const) {
      const read = await readPsdLayers(
        await deepenPsd(source, { depth, layers }),
      );
      const got = read[2].picture?.data ?? new Float32Array();
      expect(got.length).toBe(levels.length);
      for (let i = 0; i < got.length; i++) {
        const v = levels[i];
        const want =
          depth === 16 ? sample16(v) / 65535 : i % 4 === 3 ? v : linearOf(v);
        expect(got[i]).toBeCloseTo(want, 7);
      }
    }
  });

  it('writes the document drawn together and its alpha channels at that depth', async () => {
    const deep = await deepenPsd(await eightBit(), {
      depth: 32,
      layers,
      composite: document,
      alphas: [alpha],
    });
    const composite = readPsdComposite(deep);
    expect(composite.linear).toBe(true);
    for (let i = 0; i < composite.data.length; i++) {
      const v = document.data[i];
      expect(bitsOf(composite.data[i])).toBe(
        bitsOf(i % 4 === 3 ? v : linearOf(v)),
      );
    }
    const layout = layoutOf(deep);
    if (!layout) throw new Error('Not a Photoshop file.');
    expect(layout.channels).toBe(4);
    const channel = new Float32Array(24 * 16);
    eachImageRow(deep, layout, (c, y, row) => {
      if (c !== 3) return;
      const view = new DataView(row.buffer, row.byteOffset, row.byteLength);
      for (let x = 0; x < 24; x++) channel[y * 24 + x] = view.getFloat32(x * 4);
    });
    for (let p = 0; p < channel.length; p++) {
      expect(bitsOf(channel[p])).toBe(bitsOf(alpha[p]));
    }
    // The selection's name stays.
    const names = resourceBlocks(deep, layout.resources).map((b) => b.id);
    expect(names).toContain(1045);
  });

  it('only makes an 8-bit RGB file deeper', async () => {
    const deep = await encodePsd(document, { depth: 16 });
    await expect(deepenPsd(deep, { depth: 32 })).rejects.toThrow(/8-bit/);
  });
});
