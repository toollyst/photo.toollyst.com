import { describe, expect, it } from 'vitest';

import { openScratch } from '../../src/render/scratch';
import {
  spillSurface,
  surfaceRows,
  type Tile,
  tileBoxes,
  tiledSurface,
} from '../../src/render/surface';
import { scratchFolder } from './scratch-folder';
import { bitsOf, standCodec, standDevice, standPicture } from './stand-ins';

/*
 * Another photo a layer reads a band at a time (Merge photos past the
 * memory budget) is read where the engine keeps it: only those rows of
 * each tile, off the disk's scratch when it is there, never the rest of
 * it put up; the same floats bit for bit, tiles of one color too.
 */

const WIDTH = 5;
const HEIGHT = 7;
const SIDE = 3;

/** Pixel (x, y)'s RGBA: every one its own, past 0–1 too. */
const pixel = (x: number, y: number) => [x - 1.5, y * 0.25, x * y, 1 + y];

describe('a surface’s rows', () => {
  it('are read off the scratch tile by tile, only those rows', async () => {
    const { device } = standDevice();
    const { codec } = standCodec(device);
    const boxes = tileBoxes(WIDTH, HEIGHT, SIDE);
    const tiles: Tile[] = boxes.map((box, index) => {
      // One tile of one color, nothing stored.
      if (index === 3) return { color: [0.5, -1, 2, 1] };
      const floats = new Float32Array(box.width * box.height * 4);
      for (let y = 0; y < box.height; y++) {
        for (let x = 0; x < box.width; x++) {
          floats.set(pixel(box.x + x, box.y + y), (y * box.width + x) * 4);
        }
      }
      return { picture: standPicture(floats, box.width, box.height) };
    });
    const surface = tiledSurface(WIDTH, HEIGHT, SIDE, tiles, device);
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const parts: number[] = [];
    const read = scratch.readPart.bind(scratch);
    scratch.readPart = (name, at, bytes) => {
      parts.push(bytes);
      return read(name, at, bytes);
    };
    const { spilled, written } = spillSurface(surface, scratch, codec);
    await written;
    const rows = await surfaceRows(spilled, 2, 5);
    const want = new Float32Array(WIDTH * 3 * 4);
    for (let y = 2; y < 5; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const one = boxes.findIndex(
          (box) =>
            x >= box.x &&
            x < box.x + box.width &&
            y >= box.y &&
            y < box.y + box.height,
        );
        want.set(
          one === 3 ? [0.5, -1, 2, 1] : pixel(x, y),
          ((y - 2) * WIDTH + x) * 4,
        );
      }
    }
    expect(bitsOf(rows)).toEqual(bitsOf(want));
    // Each tile it lies on gave only its rows: none read whole.
    expect(parts.every((bytes) => bytes < SIDE * SIDE * 16)).toBe(true);
    expect(parts.length).toBe(3);
  });
});
