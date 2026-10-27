import { DeviceLost, gpuDevice, isLost } from './gpu/device';
import { emptyPicture } from './gpu/empty';
import {
  closePicture,
  floatsOf,
  type Picture,
  type PictureBox,
  pictureBytes,
  pictureOfFloats,
} from './gpu/picture';
import type { Scratch, Spill } from './scratch';

/*
 * Worker only. What the engine keeps of a picture (a decoded source, a
 * step's result, a preview): a surface, cut into tiles, each a GPU
 * picture, pixels on the disk's scratch (a spill), or one color all over
 * (nothing stored). The cache (`cache.ts`), the photo's state
 * (`state.ts`) and the runs hold surfaces; layers compute on pictures.
 *
 * Tiles are where a document past the GPU's side (16384 px; Photoshop
 * goes to 300,000) will be cut (G11, docs/high-bit-pipeline.md §3). Until
 * then a picture the engine computes is one tile (`surfaceOf`,
 * `pictureOf`), but everything that keeps, counts, spills and reads back
 * surfaces takes any number of tiles, so G11 changes the layers' side
 * alone.
 */

/** Straight RGBA in the working space (extended sRGB), past 0–1 too. */
export type Color = readonly [number, number, number, number];

export type Tile =
  | { picture: Picture }
  /** Its file, and how it was written (`TileCodec`): how it is read back. */
  | { spill: Spill; codec: TileCodec }
  | { color: Color };

export type Surface = {
  width: number;
  height: number;
  /**
   * The side of its tiles, in pixels: they cover it row by row, from the
   * top left, those at its right and bottom edges cut short.
   */
  side: number;
  tiles: readonly Tile[];
  /** The device its pictures are on; null when it holds none. */
  device: GPUDevice | null;
};

/** The boxes of the tiles of a `width` × `height` surface cut at `side`, row by row. */
export function tileBoxes(
  width: number,
  height: number,
  side: number,
): PictureBox[] {
  const boxes: PictureBox[] = [];
  for (let y = 0; y < height; y += side) {
    for (let x = 0; x < width; x += side) {
      boxes.push({
        x,
        y,
        width: Math.min(side, width - x),
        height: Math.min(side, height - y),
      });
    }
  }
  return boxes;
}

/** A surface of `tiles` (as many as `tileBoxes` gives). */
export function tiledSurface(
  width: number,
  height: number,
  side: number,
  tiles: readonly Tile[],
  device: GPUDevice | null,
): Surface {
  if (tiles.length !== tileBoxes(width, height, side).length) {
    throw new Error('These tiles do not cover the surface.');
  }
  const holds = tiles.some((tile) => 'picture' in tile);
  return { width, height, side, tiles, device: holds ? device : null };
}

/** `picture` as a surface of one tile: kept by the surface from now on. */
export function surfaceOf(device: GPUDevice, picture: Picture): Surface {
  const { width, height } = picture;
  return {
    width,
    height,
    side: Math.max(width, height, 1),
    tiles: [{ picture }],
    device,
  };
}

/**
 * The picture of a surface the engine computes on: its one tile, kept by
 * the surface (read it, never close it). A surface of more tiles waits
 * for G11's layers.
 */
export function pictureOf(surface: Surface): Picture {
  const [tile] = surface.tiles;
  if (surface.tiles.length !== 1) {
    throw new Error(
      `This picture is too large for the GPU engine yet: ${surface.width} × ${surface.height} px.`,
    );
  }
  if (!('picture' in tile)) {
    throw new Error('This picture is not in memory.');
  }
  return tile.picture;
}

/** The memory a surface holds: its pictures' (spills and colors hold none). */
export function surfaceBytes(surface: Surface): number {
  let total = 0;
  for (const tile of surface.tiles) {
    if ('picture' in tile) total += pictureBytes(tile.picture);
  }
  return total;
}

/** Whether a surface holds pictures of a device that was lost: nothing is left of them. */
export const isGone = (surface: Surface) =>
  surface.device !== null && isLost(surface.device);

/**
 * Checks that a surface's pictures are on `device`, the one work goes on:
 * one on a device lost meanwhile throws (`DeviceLost`), never a GPU
 * error, and the work is done again on the new one (`onSteadyDevice`).
 */
export function onDevice(surface: Surface, device: GPUDevice) {
  if (surface.device && surface.device !== device) throw new DeviceLost();
}

/** Lets a surface's pictures go (to the pool, or nowhere when their device was lost). */
export function closeSurface(surface: Surface) {
  const { device } = surface;
  if (!device) return;
  for (const tile of surface.tiles) {
    if ('picture' in tile) closePicture(device, tile.picture);
  }
}

/** How tiles' pictures become the scratch's bytes and come back exactly as they were. */
export type TileCodec = {
  /** The device tiles are read back onto. */
  device(): Promise<GPUDevice>;
  bytes(device: GPUDevice, picture: Picture): Promise<ArrayBufferView>;
  picture(
    device: GPUDevice,
    width: number,
    height: number,
    data: ArrayBuffer,
  ): Picture | Promise<Picture>;
  /** A tile of one color, made when it is read back. */
  filled(
    device: GPUDevice,
    width: number,
    height: number,
    color: Color,
  ): Picture;
  /**
   * Rows `top`–`top + lines` of a tile `width` wide, RGBA floats, from
   * only the bytes of its file `read` gives (from `at`, `bytes` of them).
   */
  rows(
    read: (at: number, bytes: number) => Promise<ArrayBuffer>,
    width: number,
    top: number,
    lines: number,
  ): Promise<Float32Array>;
};

/** The pictures' floats, every bit (past 0–1, −0, NaN's payload): RGBA, row by row. */
export const FLOAT_TILES: TileCodec = {
  device: gpuDevice,
  bytes: (device, picture) => floatsOf(device, picture),
  picture: (device, width, height, data) =>
    pictureOfFloats(device, width, height, new Float32Array(data)),
  filled: (device, width, height, color) =>
    emptyPicture(device, width, height, color),
  // A tile's rows lie one after another in its file.
  rows: async (read, width, top, lines) =>
    new Float32Array(await read(top * width * 16, lines * width * 16)),
};

/**
 * How a surface's writes to the scratch went: every one done (`all`), one
 * the scratch refused (no room, or the disk said no), or a picture that
 * could not be read off its device to write (`unread`: a lost device).
 */
export type Written = 'all' | 'refused' | 'unread';

/**
 * A surface written to `scratch`: the same surface with each picture a
 * spill (its file's name once written, null when it could not be), and
 * when every write is done: how they went. The pictures must stay open
 * until then.
 */
export function spillSurface(
  surface: Surface,
  scratch: Scratch,
  codec: TileCodec,
): { spilled: Surface; written: Promise<Written> } {
  const { device } = surface;
  const names: Promise<string | null>[] = [];
  let refused = false;
  const tiles = surface.tiles.map((tile): Tile => {
    if (!('picture' in tile) || !device) return tile;
    const { picture } = tile;
    const name = codec.bytes(device, picture).then(
      async (data) => {
        const written = await scratch.write(data).catch(() => null);
        if (!written) refused = true;
        return written;
      },
      () => null,
    );
    names.push(name);
    return {
      spill: { scratch, width: picture.width, height: picture.height, name },
      codec,
    };
  });
  return {
    spilled: { ...surface, tiles, device: null },
    written: Promise.all(names).then((all) => {
      if (all.every((name) => !!name)) return 'all';
      return refused ? 'refused' : 'unread';
    }),
  };
}

/** A tile of a spill that never got to the disk, or can't be read there. */
const NOT_ON_DISK = new Error('This picture is not on the scratch.');

/**
 * A spilled surface read back onto the codec's device: a new surface
 * whose tiles are all pictures, every value as it was written. Null when
 * any tile never got to the disk or can't be read there (what was read
 * is let go); a failure putting it up (a lost device, no memory left on
 * it) is thrown, its files kept.
 */
export async function unspillSurface(
  spilled: Surface,
  codec: TileCodec,
): Promise<Surface | null> {
  const device = await codec.device();
  const made: Picture[] = [];
  const boxes = tileBoxes(spilled.width, spilled.height, spilled.side);
  try {
    const tiles: Tile[] = [];
    for (const [index, tile] of spilled.tiles.entries()) {
      const { width, height } = boxes[index];
      let picture: Picture;
      if ('picture' in tile) throw new Error('Not spilled.');
      if ('color' in tile) {
        picture = codec.filled(device, width, height, tile.color);
      } else {
        const name = await tile.spill.name;
        if (!name) throw NOT_ON_DISK;
        const data = await tile.spill.scratch.read(name).catch(() => {
          throw NOT_ON_DISK;
        });
        picture = await codec.picture(device, width, height, data);
      }
      made.push(picture);
      tiles.push({ picture });
    }
    return tiledSurface(
      spilled.width,
      spilled.height,
      spilled.side,
      tiles,
      device,
    );
  } catch (error) {
    for (const picture of made) closePicture(device, picture);
    if (error === NOT_ON_DISK) return null;
    throw error;
  }
}

/**
 * Rows `top`–`bottom` (not including it) of a surface, RGBA floats, row
 * by row, from wherever each tile is: read off the GPU, or only those
 * rows' bytes read off the scratch (as its codec wrote them), never the
 * rest of it put up. Throws when a tile never got to the disk.
 */
export async function surfaceRows(
  surface: Surface,
  top: number,
  bottom: number,
): Promise<Float32Array> {
  const { width } = surface;
  const out = new Float32Array(width * (bottom - top) * 4);
  const boxes = tileBoxes(surface.width, surface.height, surface.side);
  for (const [index, tile] of surface.tiles.entries()) {
    const box = boxes[index];
    const y0 = Math.max(top, box.y);
    const y1 = Math.min(bottom, box.y + box.height);
    if (y0 >= y1) continue;
    const lines = y1 - y0;
    let part: Float32Array;
    if ('picture' in tile) {
      if (!surface.device) throw new Error('This picture is on no device.');
      part = await floatsOf(surface.device, tile.picture, {
        x: 0,
        y: y0 - box.y,
        width: box.width,
        height: lines,
      });
    } else if ('spill' in tile) {
      const name = await tile.spill.name;
      if (!name) throw new Error('This picture never got to the disk.');
      const { scratch } = tile.spill;
      part = await tile.codec.rows(
        (at, bytes) => scratch.readPart(name, at, bytes),
        box.width,
        y0 - box.y,
        lines,
      );
    } else {
      part = new Float32Array(box.width * lines * 4);
      for (let i = 0; i < part.length; i += 4) part.set(tile.color, i);
    }
    for (let y = 0; y < lines; y++) {
      out.set(
        part.subarray(y * box.width * 4, (y + 1) * box.width * 4),
        ((y0 - top + y) * width + box.x) * 4,
      );
    }
  }
  return out;
}

/** Removes a spilled surface's files from the scratch. */
export function forgetSurfaceSpill(spilled: Surface | null | undefined) {
  if (!spilled) return;
  for (const tile of spilled.tiles) {
    if (!('spill' in tile)) continue;
    const { spill } = tile;
    void spill.name.then((name) => {
      if (name) spill.scratch.remove(name);
    });
  }
}
