import { describe, expect, it } from 'vitest';

import { type Machine, roomOnDisk } from '../src';

const GIB = 1024 ** 3;

/**
 * The device's memory and free disk: whole bytes, or null when the device
 * can't tell; the scratch folder, a directory or none. The room on the
 * disk always leaves the margin.
 */
export function machineContract(name: string, make: () => Machine) {
  describe(`${name}: Machine`, () => {
    it('tells its memory in bytes, or nothing', async () => {
      const memory = await make().memory();
      if (memory !== null) {
        expect(Number.isInteger(memory)).toBe(true);
        expect(memory).toBeGreaterThan(0);
      }
    });

    it('tells its free disk in bytes, or nothing', async () => {
      const free = await make().freeDisk();
      if (free !== null) {
        expect(Number.isInteger(free)).toBe(true);
        expect(free).toBeGreaterThanOrEqual(0);
        expect(roomOnDisk(free)).toBeLessThan(Math.max(1, free));
      }
    });

    it('gives a scratch folder, or none', async () => {
      const folder = await make().scratch();
      if (folder !== null) expect(folder.kind).toBe('directory');
    });

    it('leaves a margin of the free disk alone', () => {
      expect(roomOnDisk(null)).toBe(0);
      expect(roomOnDisk(3 * GIB)).toBe(0);
      expect(roomOnDisk(10 * GIB)).toBe(6 * GIB);
      expect(roomOnDisk(100 * GIB)).toBe(90 * GIB);
    });
  });
}
