import {
  rowBands,
  type TileBox,
  tileBoxes,
} from '../../core/pixels/picture-tiles';
import type { Plane, SpillPool } from '../../core/pixels/spill-plane';
import {
  boxOfPicture,
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
  READ_BAND_BYTES,
} from './picture';
import { sizedParts } from './resample-filter';

/*
 * Worker only. A picture larger than one texture holds (the GPU's
 * `maxTextureDimension2D`, 16384 px a side on this Mac): its tiles, each a
 * picture that fits, side by side (high-bit-pipeline.md §3, G11). A layer
 * that makes a picture of any size (Panorama) makes it so; one tile is a
 * picture as any other.
 */

export type TiledPicture = {
  width: number;
  height: number;
  /** Row by row, covering the picture exactly (`tileBoxes`). */
  tiles: { box: TileBox; picture: Picture }[];
};

/**
 * Levels (0–255, straight, unrounded: what the CPU parts work on) as tiles
 * of at most `side` px a side, put up a band of rows at a time.
 */
export function tiledOfLevels(
  device: GPUDevice,
  pixels: { width: number; height: number; data: Float32Array },
  side: number,
): TiledPicture {
  const { width, height, data } = pixels;
  const tiles = tileBoxes(width, height, side).map((box) => {
    const picture = newPicture(device, box.width, box.height);
    const rowFloats = box.width * 4;
    for (const band of rowBands(box.height, rowFloats * 4, READ_BAND_BYTES)) {
      const floats = new Float32Array(rowFloats * band.rows);
      for (let y = 0; y < band.rows; y++) {
        const from = ((box.y + band.y + y) * width + box.x) * 4;
        for (let i = 0; i < rowFloats; i++) {
          floats[y * rowFloats + i] = data[from + i] / 255;
        }
      }
      device.queue.writeTexture(
        { texture: picture.texture, origin: [0, band.y] },
        floats,
        { bytesPerRow: rowFloats * 4, rowsPerImage: band.rows },
        [box.width, band.rows],
      );
    }
    return { box, picture };
  });
  return { width, height, tiles };
}

/** The tiled picture's RGBA floats, row by row, as one picture's. */
export async function floatsOfTiled(
  device: GPUDevice,
  tiled: TiledPicture,
): Promise<Float32Array> {
  const out = new Float32Array(tiled.width * tiled.height * 4);
  for (const { box, picture } of tiled.tiles) {
    const floats = await floatsOf(device, picture);
    for (let y = 0; y < box.height; y++) {
      out.set(
        floats.subarray(y * box.width * 4, (y + 1) * box.width * 4),
        ((box.y + y) * tiled.width + box.x) * 4,
      );
    }
  }
  return out;
}

/** Lets every tile go. */
export function closeTiled(device: GPUDevice, tiled: TiledPicture) {
  for (const { picture } of tiled.tiles) closePicture(device, picture);
}

/**
 * `picture` at `width` × `height` (sized as `sizedPicture` sizes it, in
 * parts) into a plane of `pool`'s, a band at a time, each part at most
 * `side` px a side: its RGBA floats times `scale` (`channels` 4), or
 * its RGB (`channels` 3). For work past memory (`stack/spilled.ts`).
 */
export async function planeOfPicture(
  device: GPUDevice,
  picture: Picture,
  width: number,
  height: number,
  pool: SpillPool,
  {
    side,
    channels = 4,
    scale = 1,
  }: { side: number; channels?: 3 | 4; scale?: number },
): Promise<Plane> {
  const plane = pool.plane(width, height, channels);
  const boxes: TileBox[] = [];
  const rows = Math.min(side, pool.bandRows(width * 16));
  for (const band of rowBands(height, 1, rows)) {
    for (const box of tileBoxes(width, band.rows, side)) {
      boxes.push({ ...box, y: band.y + box.y });
    }
  }
  const put = async (floats: Float32Array, box: TileBox) => {
    let values = floats;
    if (channels === 3) {
      values = new Float32Array(box.width * box.height * 3);
      for (let p = 0; p < box.width * box.height; p++) {
        values[p * 3] = floats[p * 4];
        values[p * 3 + 1] = floats[p * 4 + 1];
        values[p * 3 + 2] = floats[p * 4 + 2];
      }
    } else if (scale !== 1) {
      for (let i = 0; i < values.length; i++) values[i] *= scale;
    }
    await plane.write(values, box);
  };
  const read = async (from: Picture, at: TileBox, box: TileBox) => {
    const bytes = box.width * box.height * (16 + (channels === 3 ? 12 : 0));
    await pool.take(bytes);
    try {
      await put(await floatsOf(device, from, at), box);
    } finally {
      pool.done(bytes);
    }
  };
  if (picture.width === width && picture.height === height) {
    for (const box of boxes) await read(picture, box, box);
  } else {
    await sizedParts(device, picture, width, height, boxes, (part, box) =>
      read(part, { x: 0, y: 0, width: box.width, height: box.height }, box),
    );
  }
  return plane;
}

/** `box` of a plane of RGBA floats times `scale` as a picture, put up a band of rows at a time. */
export async function pictureOfBox(
  device: GPUDevice,
  plane: Plane,
  box: TileBox,
  pool: SpillPool,
  scale = 1,
): Promise<Picture> {
  const picture = newPicture(device, box.width, box.height);
  const rowBytes = box.width * 16;
  const most = Math.min(READ_BAND_BYTES, pool.bandRows(rowBytes) * rowBytes);
  try {
    for (const band of rowBands(box.height, rowBytes, most)) {
      const floats = (await plane.read({
        x: box.x,
        y: box.y + band.y,
        width: box.width,
        height: band.rows,
      })) as Float32Array;
      if (scale !== 1) {
        for (let i = 0; i < floats.length; i++) floats[i] /= scale;
      }
      device.queue.writeTexture(
        { texture: picture.texture, origin: [0, band.y] },
        floats,
        { bytesPerRow: rowBytes, rowsPerImage: band.rows },
        [box.width, band.rows],
      );
      pool.done(floats);
    }
  } catch (error) {
    closePicture(device, picture);
    throw error;
  }
  return picture;
}

/**
 * A plane of RGBA floats times `scale` (255: levels, what the CPU parts
 * work on) as tiles of at most `side` px a side, a band of rows at a
 * time, as `tiledOfLevels`.
 */
export async function tiledOfPlane(
  device: GPUDevice,
  plane: Plane,
  side: number,
  pool: SpillPool,
  scale: number,
): Promise<TiledPicture> {
  const { width, height } = plane;
  const tiles: TiledPicture['tiles'] = [];
  try {
    for (const box of tileBoxes(width, height, side)) {
      const picture = await pictureOfBox(device, plane, box, pool, scale);
      tiles.push({ box, picture });
    }
  } catch (error) {
    for (const { picture } of tiles) closePicture(device, picture);
    throw error;
  }
  return { width, height, tiles };
}

/** `picture` as tiles of at most `side` px a side: itself where it fits, else cut (it is let go). */
export function tiledOfPicture(
  device: GPUDevice,
  picture: Picture,
  side: number,
): TiledPicture {
  const { width, height } = picture;
  const boxes = tileBoxes(width, height, side);
  if (boxes.length === 1) {
    return { width, height, tiles: [{ box: boxes[0], picture }] };
  }
  const tiles = boxes.map((box) => ({
    box,
    picture: boxOfPicture(device, picture, box),
  }));
  closePicture(device, picture);
  return { width, height, tiles };
}

/** A plane of RGB floats as one opaque picture, a band of rows at a time (what merging photos makes). */
export async function pictureOfPlane(
  device: GPUDevice,
  plane: Plane,
  pool: SpillPool,
): Promise<Picture> {
  const { width, height } = plane;
  const picture = newPicture(device, width, height);
  const rowBytes = width * 16;
  const most = Math.min(READ_BAND_BYTES, pool.bandRows(rowBytes) * rowBytes);
  try {
    for (const band of rowBands(height, rowBytes, most)) {
      const rgb = await plane.read({
        x: 0,
        y: band.y,
        width,
        height: band.rows,
      });
      const out = new Float32Array(width * band.rows * 4);
      await pool.take(out.byteLength);
      for (let p = 0; p < width * band.rows; p++) {
        out[p * 4] = rgb[p * 3];
        out[p * 4 + 1] = rgb[p * 3 + 1];
        out[p * 4 + 2] = rgb[p * 3 + 2];
        out[p * 4 + 3] = 1;
      }
      pool.done(rgb);
      device.queue.writeTexture(
        { texture: picture.texture, origin: [0, band.y] },
        out,
        { bytesPerRow: rowBytes, rowsPerImage: band.rows },
        [width, band.rows],
      );
      pool.done(out);
    }
  } catch (error) {
    closePicture(device, picture);
    throw error;
  }
  return picture;
}
