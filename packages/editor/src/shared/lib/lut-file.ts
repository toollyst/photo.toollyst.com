import { type Lut, lutAsset, parseCube } from '@photo/engine';

import { msg } from '../i18n';

/** Big enough for Adobe's largest table, 256 points a side, written out long. */
const MAX_FILE = 1024 * 1024 * 1024;

export const isLutFile = (file: File) => /\.cube$/i.test(file.name);

/**
 * Reads a `.cube` file into its own table (the file's grid, in floats),
 * given to `keep` as an asset, and the LUT a step keeps: its name and that
 * asset. Throws why not.
 */
export async function lutFromFile(
  file: File,
  keep: (blob: Blob, id: string) => unknown,
): Promise<Lut> {
  if (file.size > MAX_FILE) throw new Error(msg('The file is over 1 GB.'));
  const parsed = parseCube(new Uint8Array(await file.arrayBuffer()));
  const { id, blob } = lutAsset(parsed);
  keep(blob, id);
  return {
    name: parsed.title || file.name.replace(/\.cube$/i, ''),
    asset: id,
  };
}
