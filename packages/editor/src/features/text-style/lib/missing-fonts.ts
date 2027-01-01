import { fontsInText, type PhotoDocument } from '@photo/doc';
import { localFontName } from '@photo/engine';

import { installedFonts } from './installed-fonts';

/**
 * The fonts a photo's texts are set in that this device hasn't (installed on
 * the one they were made on), by their values in the text, most used first.
 * None where the device doesn't tell its fonts.
 */
export async function missingFonts(photo: PhotoDocument): Promise<string[]> {
  const local = fontsInText(photo)
    .map(({ font }) => font)
    .filter((font) => localFontName(font) !== null);
  if (!local.length) return [];
  const here = await installedFonts().catch(() => []);
  if (!here.length) return [];
  const names = new Set(here.map(({ name }) => name));
  return local.filter((font) => !names.has(localFontName(font) ?? ''));
}
