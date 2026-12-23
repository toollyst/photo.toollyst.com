import { afterEach, describe, expect, it } from 'vitest';

import type { Deflater } from '../../src/codecs/deflate';
import type { FloatRows } from '../../src/codecs/float-bands';
import { floatTiffRows } from '../../src/codecs/float-tiff';
import { layoutOf } from '../../src/codecs/psd-channels';
import { deepenPsd } from '../../src/codecs/psd-deep';
import { encodePsd } from '../../src/codecs/psd-file';
import { connectFiles, writePixelFile } from '../../src/render/files';
import { GivenPorts } from '../../src/render/given-ports';
import { type Meter, memoryMeter } from '../../testing/memory';

/*
 * A layered deep Photoshop file is made a layer and a band at a time
 * (E-06): each layer drawn into a pixel file (`writePixelFile`, the real
 * one, only the deflate a stand-in), then read back by bands into the
 * file. What is held grows neither with the document's height nor with
 * its layers. The skeleton is ours (ag-psd's own memory: `doc`'s
 * psd-skeleton.test.ts).
 */

const WIDTH = 256;
/** A band of tiles of this width. */
const BAND = WIDTH * 256 * 16;
const PART = 256 * 1024;

const ports = GivenPorts.prototype;
const { get, ask } = ports;

let meter: Meter | null = null;
afterEach(() => {
  meter?.stop();
  meter = null;
  Object.assign(ports, { get, ask });
});

/** A 1 × 1 document whose layers say they are `WIDTH` × `height`, with nothing in them. */
async function skeleton(count: number, height: number) {
  const pixel = { width: 1, height: 1, data: new Float32Array([0, 0, 0, 0.5]) };
  const blob = await encodePsd(pixel, {
    depth: 8,
    compression: 'none',
    layers: Array.from({ length: count }, (_, k) => ({
      name: `Layer ${k}`,
      picture: pixel,
      left: 0,
      top: 0,
      id: k + 1,
    })),
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  let at = (layoutOf(bytes)?.layerInfo?.[0] ?? 0) + 2;
  for (let k = 0; k < count; k++) {
    view.setInt32(at + 8, height);
    view.setInt32(at + 12, WIDTH);
    at += 18 + 4 * 6 + 12;
    at += 4 + view.getUint32(at);
  }
  return bytes;
}

async function heldFor(count: number, height: number, depth: 16 | 32) {
  const base = await skeleton(count, height);
  const watching = await memoryMeter();
  meter = watching;
  // The workers' side of a pixel file: each tile half its size. The band
  // goes with its question, as a transferred one does.
  connectFiles(() => {});
  // Not `vi.spyOn`: it keeps what it was asked with.
  ports.get = async () => [null as unknown as MessagePort];
  ports.ask = async () => {
    await watching.look();
    return [new Uint8Array(BAND / 2)] as never;
  };
  const shape = { width: WIDTH, height, samples: 4 } as const;
  const drawn = () =>
    writePixelFile(
      shape,
      (_top, rows) => new Float32Array(WIDTH * rows * 4).fill(0.25),
      { held: 2 * BAND, part: PART },
    );
  const rowsOfFile = async (file: Blob): Promise<FloatRows> =>
    floatTiffRows(file, async (_bytes, most) => {
      await watching.look();
      return new Uint8Array(most);
    });
  const half = async (bytes: Uint8Array) =>
    new Uint8Array(Math.ceil(bytes.length / 2));
  const deflater: Deflater = {
    pack: half,
    open: () => ({
      push: half,
      finish: async () => new Uint8Array(4),
      abort: () => {},
    }),
  };
  const layers = new Map();
  for (let k = 1; k <= count; k++) {
    layers.set(k, {
      picture: await rowsOfFile(await drawn()),
      left: 0,
      top: 0,
    });
  }
  const file = await deepenPsd(
    base,
    {
      depth,
      size: { width: WIDTH, height },
      layers,
      composite: await rowsOfFile(await drawn()),
    },
    deflater,
    undefined,
    { band: BAND, part: PART },
  );
  watching.stop();
  return {
    size: file.size,
    peak: watching.peak(),
    largest: watching.largest(),
  };
}

describe('what a layered deep Photoshop file holds while it is made', () => {
  for (const depth of [16, 32] as const) {
    it(`grows with neither its height nor its layers: ${depth} bits`, async () => {
      const small = await heldFor(2, 2048, depth);
      const tall = await heldFor(2, 4 * 2048, depth);
      const many = await heldFor(8, 2048, depth);
      expect(tall.size).toBeGreaterThan(3 * small.size);
      expect(many.size).toBeGreaterThan(2 * small.size);
      expect(small.peak).toBeGreaterThan(BAND);
      for (const more of [tall, many]) {
        expect(more.peak).toBeLessThanOrEqual(small.peak * 1.1);
        expect(more.largest).toBeLessThanOrEqual(BAND);
      }
    }, 60_000);
  }
});
