import { extensionFor } from '../../../shared/lib/format';
import type { ImageAsset } from '../../../shared/lib/image';

/** "sunset-03.jpg": numbered in reading order, so they sort and post in order. */
export const tileFileName = (
  baseName: string,
  index: number,
  tile: ImageAsset,
) =>
  `${baseName}-${String(index + 1).padStart(2, '0')}.${extensionFor(tile.type)}`;

const _filesOf = (tiles: ImageAsset[], baseName: string) =>
  tiles.map(
    (tile, index) =>
      new File([tile.blob], tileFileName(baseName, index, tile), {
        type: tile.type,
      }),
  );
