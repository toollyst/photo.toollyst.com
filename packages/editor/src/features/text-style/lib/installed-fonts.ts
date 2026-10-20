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
