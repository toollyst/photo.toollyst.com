import { rowBands, type TileBox, tileBoxes } from '../../core/picture-tiles';
import {
  closePicture,
  floatsOf,
  newPicture,
  type Picture,
  READ_BAND_BYTES,
} from './picture';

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
