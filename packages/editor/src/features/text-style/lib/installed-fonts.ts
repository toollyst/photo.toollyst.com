import { type FontAxes, fontAxes } from '@photo/engine';
import type { InstalledFont } from '@photo/platform';

import { localFonts } from '../../../shared/platform';

/**
 * The fonts installed on this device, by full name, for a font menu or an
 * agent (Photoshop's and Illustrator's font lists). The browser may ask the
 * person once; none where the device can't tell.
 */
export async function installedFonts(): Promise<InstalledFont[]> {
  return (await localFonts()?.list()) ?? [];
}

/**
 * A font's axes and named instances, for a variable font's sliders: a
 * font file a photo holds or an installed font (its `font` value), read
 * here; none for one that doesn't vary, null when it can't be read.
 */
export const variableFontAxes = (font: string): Promise<FontAxes | null> =>
  fontAxes(font);
