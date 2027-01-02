import type { PsdFile, PsdPicture } from '@photo/doc';
import { encodePsd } from '@photo/engine/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  pictureFile,
  readPsdFile,
} from '../../src/features/open-photo/lib/psd-pictures';
import type { AgPsd } from '../../src/shared/lib/ag-psd';

/*
 * A 16- or 32-bit Photoshop file's layers and masks keep their precision
 * (docs/high-bit-pipeline.md, P2): float TIFFs the render worker writes,
 * the layer's colors from the file's profile (32 bits: linear light),
 * never rounded to the 8-bit PNG an 8-bit file's are. The library reads
 * the deep file without its own picture, which it reads at 8 bits only.
 */

const written = vi.hoisted(
  () => [] as { width: number; height: number; data: Float32Array }[],
);

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return {
    ...engine,
    renderEngine: {
      writeFloatFile: async (picture: (typeof written)[number]) => {
        written.push(picture);
        return new Blob(['tiff'], { type: 'image/tiff' });
      },
    },
  };
});

const merged = vi.hoisted(() => new Blob(['merged']));

vi.mock('../../src/features/open-photo/lib/decoded-file', async (original) => ({
  ...(await original<object>()),
  decodedToPng: async () => ({ blob: merged }),
}));

beforeEach(() => {
  written.length = 0;
});

const psd = { width: 4, height: 2 } as PsdFile;

describe('a deep Photoshop file’s pixels', () => {
  it('keeps a 16-bit layer’s levels in its box, from the file’s profile', async () => {
    const profile = Uint8Array.of(1, 2, 3);
    const layer = {
      left: 1,
      top: 0,
      imageData: {
        width: 1,
        height: 1,
        data: new Uint16Array([0x3001, 0x3002, 0x3003, 65535]),
      },
    };
    const picture = {
      key: '0',
      kind: 'layer',
      layer,
      box: { x: 0, y: 0, width: 2, height: 1 },
    } as unknown as PsdPicture;
    const file = await pictureFile(psd, picture, profile);
    expect(file?.type).toBe('image/tiff');
    expect(written).toHaveLength(1);
    const [made] = written;
    expect(made).toMatchObject({ width: 2, height: 1, profile });
    expect('linear' in made).toBe(false);
    expect([...made.data]).toEqual(
      [0, 0, 0, 0, 0x3001, 0x3002, 0x3003, 65535].map((v) =>
        Math.fround(v / 65535),
      ),
    );
  });

  it('takes 32 bits as linear light, and a mask as how much shows', async () => {
    const light = {
      key: '1',
      kind: 'layer',
      layer: {
        left: 0,
        top: 0,
        imageData: { width: 1, height: 1, data: Float32Array.of(2.5, 0, 0, 1) },
      },
      box: { x: 0, y: 0, width: 1, height: 1 },
    } as unknown as PsdPicture;
    await pictureFile(psd, light);
    expect(written[0]).toMatchObject({ linear: true });
    expect(written[0].data[0]).toBe(2.5);
    const mask = {
      key: '1:mask',
      kind: 'mask',
      mask: {
        left: 2,
        top: 1,
        defaultColor: 255,
        imageData: {
          width: 1,
          height: 1,
          data: new Uint16Array([0, 0, 0, 65535]),
        },
      },
    } as unknown as PsdPicture;
    await pictureFile(psd, mask);
    expect(written[1]).toMatchObject({ width: 4, height: 2, samples: 1 });
    expect([...written[1].data]).toEqual([1, 1, 1, 1, 1, 1, 0, 1]);
  });

  it('is read without its own picture, which the engine reads', async () => {
    const asked: Record<string, unknown>[] = [];
    const reader = {
      readPsd: (_: ArrayBuffer, options: Record<string, unknown>) => {
        asked.push(options);
        return psd;
      },
    } as unknown as AgPsd;
    const picture = { width: 2, height: 1, data: new Float32Array(8).fill(1) };
    for (const depth of [8, 16, 32] as const) {
      const bytes = new Uint8Array(
        await (await encodePsd(picture, { depth })).arrayBuffer(),
      );
      await readPsdFile(reader, bytes.slice().buffer, {
        skipLinkedFilesData: true,
      });
    }
    expect(asked.map((options) => options.skipCompositeImageData)).toEqual([
      true,
      true,
      true,
    ]);
  });
});

describe('a smart object’s file', () => {
  /** A file of one picture, and what it says of it: 1 that it was saved with it, 0 that it wasn't. */
  async function held(pictured: 0 | 1) {
    const picture = { width: 2, height: 1, data: new Float32Array(8).fill(1) };
    const file = await encodePsd(picture, { depth: 16 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const header = 26;
    const resources = header + 4 + view.getUint32(header);
    // Photoshop's version info, before the others.
    const info = Uint8Array.of(
      ...[0x38, 0x42, 0x49, 0x4d, 0x04, 0x21, 0, 0],
      ...[0, 0, 0, 14, 0, 0, 0, 1, pictured, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    );
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(
      0,
      view.getUint32(resources) + info.length,
    );
    return new Uint8Array([
      ...bytes.subarray(0, resources),
      ...length,
      ...info,
      ...bytes.subarray(resources + 4),
    ]);
  }
  const smart = (data: Uint8Array) =>
    ({
      key: '0',
      kind: 'smart',
      smart: { data, type: 'psd' },
    }) as unknown as PsdPicture;

  it('gives its picture, and none when it was saved without one', async () => {
    expect(await pictureFile(psd, smart(await held(1)))).toBe(merged);
    expect(await pictureFile(psd, smart(await held(0)))).toBeNull();
  });
});
