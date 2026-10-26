import { describe, expect, it } from 'vitest';

import { openScratch } from '../../src/render/scratch';
import { scratchFolder } from './scratch-folder';

/*
 * The disk's scratch keeps raw bytes and gives them back exactly: float
 * pixels bit for bit, the odd values too. It starts empty, never holds
 * more than its room, and a file removed is gone from the disk.
 */

/** Floats a picture may hold: past white, below black, and the odd ones. */
const FLOATS = Float32Array.of(
  0,
  -0,
  1,
  0.1,
  1 / 3,
  -0.25,
  7.5,
  1e-45,
  3.4e38,
  Number.POSITIVE_INFINITY,
  Number.NaN,
  0.5,
);

const bitsOf = (data: ArrayBufferLike) => [...new Uint32Array(data)];

describe('the scratch', () => {
  it('gives float pixels back bit for bit', async () => {
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    // A NaN with a payload of its own.
    const floats = FLOATS.slice();
    new Uint32Array(floats.buffer)[10] = 0x7fc12345;
    const name = await scratch.write(floats);
    expect(name).not.toBeNull();
    const back = await scratch.read(name as string);
    expect(bitsOf(back)).toEqual(bitsOf(floats.buffer));
  });

  it('writes only the view it is given', async () => {
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const part = FLOATS.subarray(2, 6);
    const back = await scratch.read((await scratch.write(part)) as string);
    expect(bitsOf(back)).toEqual(bitsOf(FLOATS.slice(2, 6).buffer));
  });

  it('reads a part without the rest, bit for bit', async () => {
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const name = (await scratch.write(FLOATS)) as string;
    const part = await scratch.readPart(name, 8, 16);
    expect(bitsOf(part)).toEqual(bitsOf(FLOATS.slice(2, 6).buffer));
    await expect(
      scratch.readPart(name, FLOATS.byteLength - 4, 8),
    ).rejects.toThrow(/past the picture/);
  });

  it('empties its folder when it starts', async () => {
    const { folder, files } = scratchFolder({
      'old-1.raw': new Uint8Array(64),
      'old-2.raw': new Uint8Array(64),
    });
    await openScratch(folder, 1 << 20);
    expect([...files.keys()]).toEqual([]);
  });

  it('holds no more than its room', async () => {
    const { folder, files } = scratchFolder();
    const scratch = await openScratch(folder, 100);
    const first = await scratch.write(new Uint8Array(60));
    expect(first).not.toBeNull();
    expect(await scratch.write(new Uint8Array(60))).toBeNull();
    expect(files.size).toBe(1);
    scratch.remove(first as string);
    expect(await scratch.write(new Uint8Array(60))).not.toBeNull();
    scratch.setRoom(10);
    expect(await scratch.write(new Uint8Array(20))).toBeNull();
  });

  it('removes a file from the disk', async () => {
    const { folder, files } = scratchFolder();
    const scratch = await openScratch(folder, 1 << 20);
    const name = (await scratch.write(new Uint8Array(8))) as string;
    scratch.remove(name);
    await Promise.resolve();
    expect(files.size).toBe(0);
    await expect(scratch.read(name)).rejects.toThrow();
  });
});
