import { createCanvas } from '../canvas';
import { DEFAULT_OUTPUT, encodeBitmap, thumbnailOf } from '../encode';
import type { TileReport } from '../protocol';
import { type Settings, STALE } from '../state';

/*
 * Worker only. A `split` output: the result cut into a grid, a file a tile.
 */

/** Cuts the result into a grid and encodes every tile, in reading order. */
export async function encodeTiles(
  bitmap: ImageBitmap,
  settings: Settings,
  sourceType: string,
  live: () => boolean,
): Promise<TileReport[]> {
  const split = settings.split;
  if (!split || split.columns * split.rows <= 1) return [];
  const tiles: TileReport[] = [];
  for (let row = 0; row < split.rows; row++) {
    for (let column = 0; column < split.columns; column++) {
      if (!live()) throw STALE;
      const x = Math.round((bitmap.width * column) / split.columns);
      const y = Math.round((bitmap.height * row) / split.rows);
      const width =
        Math.round((bitmap.width * (column + 1)) / split.columns) - x;
      const height = Math.round((bitmap.height * (row + 1)) / split.rows) - y;
      const [canvas, context] = createCanvas(width, height);
      context.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
      const tile = canvas.transferToImageBitmap();
      try {
        const encoded = await encodeBitmap(
          tile,
          settings.output ?? DEFAULT_OUTPUT,
          sourceType,
        );
        tiles.push({
          blob: encoded.blob,
          width: encoded.width,
          height: encoded.height,
          thumb: await thumbnailOf(tile),
        });
      } finally {
        tile.close();
      }
    }
  }
  return tiles;
}
