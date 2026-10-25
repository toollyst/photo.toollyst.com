import { cutToBytes, FILE_NAME_BYTES, fitFileName } from '@photo/doc';

import { extensionFor } from '../../../shared/lib/format';
import type { ImageAsset } from '../../../shared/lib/image';

/**
 * "sunset-03.jpg", or "card-02-Back.png" for an artboard: numbered in
 * order, so they sort and post in order, and named when the piece is.
 */
export const pieceFileName = (
  baseName: string,
  index: number,
  extension: string,
  name?: string,
) => {
  const label = name?.replace(/[\\/:*?"<>|]+/g, '-').trim();
  // Cut to fit by bytes (RT-163): the piece's name to at most half, then
  // the photo's; the number and extension stay whole.
  const named = label ? `-${cutToBytes(label, FILE_NAME_BYTES / 2)}` : '';
  return fitFileName(
    baseName,
    `-${String(index + 1).padStart(2, '0')}${named}.${extension}`,
  );
};

/** A tile's (or an artboard's) file name, by `pieceFileName`. */
export const tileFileName = (
  baseName: string,
  index: number,
  tile: ImageAsset & { name?: string },
) => pieceFileName(baseName, index, extensionFor(tile.type), tile.name);

const _filesOf = (tiles: ImageAsset[], baseName: string) =>
  tiles.map(
    (tile, index) =>
      new File([tile.blob], tileFileName(baseName, index, tile), {
        type: tile.type,
      }),
  );
