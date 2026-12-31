import { describe, expect, it } from 'vitest';

import {
  memoryDisk,
  OutOfDisk,
  SpillPool,
} from '../../../src/core/pixels/spill-plane';
import { openScratch } from '../../../src/render/scratch';
import { scratchFolder } from '../../render/scratch-folder';

/*
 * A plane larger than its pool's limit: the bands not used for the
 * longest go to the disk and come back bit for bit (the odd floats too);
 * what the pool holds stays within its limit; a band read back and not
 * changed is not written again; and a disk without room says so.
 */

const bitsOf = (values: ArrayLike<number>) => [
  ...new Uint32Array(Float32Array.from(values).buffer),
];

/** 100 × 60 RGBA floats: 96,000 bytes, each pixel its own, odd values among them. */
function picture() {
  const data = new Float32Array(100 * 60 * 4);
  for (let i = 0; i < data.length; i++) data[i] = Math.sin(i) * 3;
  data[5] = Number.NaN;
  data[6] = Number.POSITIVE_INFINITY;
  data[7] = -0;
  new Uint32Array(data.buffer)[8] = 0x7fc12345;
  return data;
}

describe('a plane past its pool', () => {
  it('spills and reads back every value bit for bit', async () => {
    const disk = memoryDisk();
    const pool = new SpillPool(16 * 1024, disk);
    const plane = pool.plane(100, 60, 4);
    const data = picture();
    await plane.write(data);
    expect(pool.peak).toBeLessThanOrEqual(16 * 1024);
    expect(disk.files.size).toBeGreaterThan(0);
    const part = await plane.read({ x: 13, y: 7, width: 31, height: 41 });
    const want: number[] = [];
    for (let y = 7; y < 48; y++) {
      want.push(...data.subarray((y * 100 + 13) * 4, (y * 100 + 44) * 4));
    }
    expect(bitsOf(part)).toEqual(bitsOf(want));
    pool.done(part);
    expect(pool.held).toBeLessThanOrEqual(16 * 1024);
  });

  it('writes a band it read back again only once it changed', async () => {
    const pool = new SpillPool(8 * 1024, memoryDisk());
    const plane = pool.plane(64, 64, 1);
    await plane.write(Float32Array.from({ length: 64 * 64 }, (_, i) => i));
    // The first read writes out the bands still only in memory.
    pool.done(await plane.read());
    const written = pool.written;
    for (let round = 0; round < 3; round++) pool.done(await plane.read());
    // Read, never changed: what went to the disk is still there.
    expect(pool.written).toBe(written);
    expect(pool.readBack).toBeGreaterThan(0);
    await plane.write(new Float32Array(64).fill(7), {
      x: 0,
      y: 10,
      width: 64,
      height: 1,
    });
    const back = await plane.read({ x: 0, y: 9, width: 64, height: 3 });
    expect(back[0]).toBe(9 * 64);
    expect(back[64]).toBe(7);
    expect(back[128]).toBe(11 * 64);
  });

  it('holds bytes as bytes, and 0 where never written', async () => {
    const pool = new SpillPool(1024, memoryDisk());
    const plane = pool.plane(40, 40, 1, 'byte');
    await plane.write(new Uint8Array(40 * 20).fill(1), {
      x: 0,
      y: 0,
      width: 40,
      height: 20,
    });
    const all = await plane.read();
    expect(all).toBeInstanceOf(Uint8Array);
    expect(all.slice(0, 800).every((v) => v === 1)).toBe(true);
    expect(all.slice(800).every((v) => v === 0)).toBe(true);
  });

  it('says the disk has no room, and lets everything go when closed', async () => {
    const disk = memoryDisk(4096);
    const pool = new SpillPool(4096, disk);
    const plane = pool.plane(100, 60, 4);
    await expect(plane.write(picture())).rejects.toBeInstanceOf(OutOfDisk);
    pool.close();
    expect(disk.files.size).toBe(0);
    expect(pool.held).toBe(0);
    expect(pool.onDisk).toBe(0);
  });

  it('tells what it holds, so the budget can count it', async () => {
    let told = 0;
    const pool = new SpillPool(16 * 1024, memoryDisk(), (change) => {
      told += change;
    });
    const plane = pool.plane(100, 60, 4);
    await plane.write(picture());
    expect(told).toBe(pool.held);
    pool.close();
    expect(told).toBe(0);
  });

  it('spills to the engine’s scratch, which says what it has free', async () => {
    const { folder } = scratchFolder();
    const scratch = await openScratch(folder, 128 * 1024);
    const pool = new SpillPool(16 * 1024, scratch);
    const plane = pool.plane(100, 60, 4);
    const data = picture();
    await plane.write(data);
    expect(scratch.free()).toBe(128 * 1024 - pool.onDisk);
    expect(bitsOf(await plane.read())).toEqual(bitsOf(data));
    pool.close();
    expect(scratch.free()).toBe(128 * 1024);
  });
});
