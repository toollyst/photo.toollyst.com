import { encodeLut, type Lut, parseCube, resampleLut } from '@photo/engine';

import { msg } from '../i18n';

/** Big enough for a 65-point 3D table written out with long decimals. */
const MAX_FILE = 40 * 1024 * 1024;

export const isLutFile = (file: File) => /\.cube$/i.test(file.name);

/** Reads a `.cube` file into the small table a step keeps, or throws why not. */
export async function lutFromFile(file: File): Promise<Lut> {
  if (file.size > MAX_FILE) throw new Error(msg('The file is over 40 MB.'));
  const parsed = parseCube(await file.text());
  return {
    name: parsed.title || file.name.replace(/\.cube$/i, ''),
    data: encodeLut(resampleLut(parsed)),
  };
}
