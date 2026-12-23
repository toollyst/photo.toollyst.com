import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BIG_TIFF_NOTE,
  DEFAULT_OUTPUT,
  encodePicture,
} from '../../src/render/encode';
import type { Picture } from '../../src/render/gpu/picture';

/*
 * A deep file is written while its picture is read off the GPU (E-06): a
 * smaller copy made for it stays till the file is written and is let go
 * once, also when writing fails; and a BigTIFF is said, after anything
 * else there is to say.
 */

const world = vi.hoisted(() => ({
  open: new Set<object>(),
  closed: 0,
  /** What the writer does with the picture it is given. */
  write: (_width: number): number => 0,
  bigTiff: false,
}));

vi.mock('../../src/render/gpu/picture', async (original) => ({
  ...(await original<object>()),
  closePicture: (_: unknown, picture: object) => {
    if (!world.open.delete(picture)) throw new Error('Let go twice.');
    world.closed++;
  },
  floatsOf: async (_: unknown, picture: object) => {
    if (!world.open.has(picture)) throw new Error('Read after it was let go.');
    return new Float32Array(4);
  },
}));
vi.mock('../../src/render/gpu/copies', async (original) => ({
  ...(await original<object>()),
  scaledPicture: (_: unknown, _from: object, size: object) => {
    const made = { ...size };
    world.open.add(made);
    return made;
  },
}));
vi.mock('../../src/codecs/deep-file', async (original) => ({
  ...(await original<object>()),
  encodeDeepFile: async (
    source: { width: number; rows(top: number, rows: number): unknown },
    file: { type: string },
  ) => {
    await source.rows(0, 1);
    const size = world.write(source.width);
    await source.rows(1, 1);
    return {
      blob: new Blob([new Uint8Array(size)], { type: file.type }),
      bigTiff: world.bigTiff,
    };
  },
}));

const picture = { width: 1000, height: 1000 } as Picture;
const device = {} as GPUDevice;
const settings = {
  ...DEFAULT_OUTPUT,
  format: 'image/tiff',
  depth: 32,
} as const;
const encode = (more: object = {}) =>
  encodePicture(device, picture, { ...settings, ...more }, 'image/png');

beforeEach(() => {
  world.open = new Set([picture]);
  world.closed = 0;
  world.write = () => 100;
  world.bigTiff = false;
});

describe('a deep file from the GPU’s picture', () => {
  it('reads the picture itself, which is the caller’s to let go', async () => {
    const made = await encode();
    expect([made.width, made.note, world.closed]).toEqual([1000, undefined, 0]);
  });

  it('is said to be a BigTIFF when it is one', async () => {
    world.bigTiff = true;
    expect((await encode()).note).toBe(BIG_TIFF_NOTE);
  });

  it('lets each smaller copy go once it is written, and says a BigTIFF last', async () => {
    world.bigTiff = true;
    world.write = (width) => width * 10;
    const made = await encode({ targetKB: 5, shrink: true });
    expect(made.blob.size).toBeLessThanOrEqual(5000);
    expect(made.note).toMatch(/^Shrunk to .* 5 KB\. The file is over 4 GB/);
    expect(world.closed).toBeGreaterThan(0);
    expect([...world.open]).toEqual([picture]);
  });

  it('lets the copy go when writing fails', async () => {
    world.write = (width) => {
      if (width < 1000) throw new Error('No memory.');
      return 10_000;
    };
    await expect(encode({ targetKB: 5, shrink: true })).rejects.toThrow(
      'No memory.',
    );
    expect(world.closed).toBe(1);
    expect([...world.open]).toEqual([picture]);
  });
});
