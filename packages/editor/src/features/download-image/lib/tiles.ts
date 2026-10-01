import { extensionFor } from '../../../shared/lib/format';
import type { ImageAsset } from '../../../shared/lib/image';
import { createZip } from '../../../shared/lib/zip';

import { saveBlob } from './save';

/** "sunset-03.jpg": numbered in reading order, so they sort and post in order. */
export const tileFileName = (
  baseName: string,
  index: number,
  tile: ImageAsset,
) =>
  `${baseName}-${String(index + 1).padStart(2, '0')}.${extensionFor(tile.type)}`;

const filesOf = (tiles: ImageAsset[], baseName: string) =>
  tiles.map(
    (tile, index) =>
      new File([tile.blob], tileFileName(baseName, index, tile), {
        type: tile.type,
      }),
  );

export async function downloadTilesZip(tiles: ImageAsset[], baseName: string) {
  const zip = await createZip(
    tiles.map((tile, index) => ({
      name: tileFileName(baseName, index, tile),
      blob: tile.blob,
    })),
  );
  saveBlob(zip, `${baseName}.zip`);
}

/** Whether the system share sheet takes these files (mostly phones). */
export function canShareTiles(tiles: ImageAsset[], baseName: string): boolean {
  try {
    return (
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: filesOf(tiles, baseName) })
    );
  } catch {
    return false;
  }
}

/** Opens the share sheet. Resolves false if the user closed it. */
export async function shareTiles(
  tiles: ImageAsset[],
  baseName: string,
): Promise<boolean> {
  try {
    await navigator.share({ files: filesOf(tiles, baseName) });
    return true;
  } catch {
    return false;
  }
}
