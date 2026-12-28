import type { SaveFolder } from '@photo/platform';

import { saveFolders } from '../../../shared/platform';
import type { Existing, ExportTo } from './export';

/**
 * Where files go: the folder there was, asked for where it has to be; null
 * when the person changed their mind. Call it on a click.
 */
export async function placeFor(
  folder: SaveFolder | null,
  existing: Existing,
  isPhone: boolean,
): Promise<ExportTo | null> {
  const folders = saveFolders();
  if (!folders) return { kind: isPhone ? 'share' : 'download' };
  // The person lets a browser write in it again, or it is gone.
  const again = folder && (await folders.again(folder.id));
  const to =
    again ?? (folder || folders.show ? await folders.pick() : undefined);
  if (to === null) return null;
  return to ? { kind: 'folder', folder: to, existing } : { kind: 'download' };
}
