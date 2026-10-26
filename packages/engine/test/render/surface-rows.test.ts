import { describe, expect, it } from 'vitest';

import { openScratch } from '../../src/render/scratch';
import {
  spillSurface,
  surfaceRows,
  type Tile,
  type TileCodec,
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

  it('are read as the codec wrote them', async () => {
    const { device } = standDevice();
    const { codec: floats } = standCodec(device);
    // Rows written bottom first, and read so.
    const flipped = (data: Float32Array, width: number) => {
      const row = width * 4;
      const out = new Float32Array(data.length);
      for (let at = 0; at < data.length; at += row) {
        out.set(data.subarray(at, at + row), data.length - at - row);
      }
      return out;
    };
    const tall = new Map<number, number>();
    const codec: TileCodec = {
      ...floats,
      bytes: async (_, picture) => {
        tall.set(picture.width, picture.height);
        return flipped(
          (picture as unknown as { floats: Float32Array }).floats,
          picture.width,
        );
      },
      rows: async (read, width, top, lines) => {
        const height = tall.get(width) ?? 0;
        const row = width * 16;
        const part = new Float32Array(
          await read((height - top - lines) * row, lines * row),
        );
        return flipped(part, width);
      },
    };
    const floatsOf = new Float32Array(WIDTH * HEIGHT * 4);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        floatsOf.set(pixel(x, y), (y * WIDTH + x) * 4);
      }
    }
    const surface = tiledSurface(
      WIDTH,
      HEIGHT,
      HEIGHT,
      [{ picture: standPicture(floatsOf, WIDTH, HEIGHT) }],
      device,
    );
    const scratch = await openScratch(scratchFolder().folder, 1 << 20);
    const { spilled, written } = spillSurface(surface, scratch, codec);
    await written;
    const rows = await surfaceRows(spilled, 2, 5);
    expect(bitsOf(rows)).toEqual(
      bitsOf(floatsOf.subarray(2 * WIDTH * 4, 5 * WIDTH * 4)),
    );
  });
});
