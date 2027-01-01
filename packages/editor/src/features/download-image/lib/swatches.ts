import type { Swatch } from '@photo/doc';
import { writeAse } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';
import { stripExtension } from '../../../shared/lib/format';
import { saver } from '../../../shared/platform';

/** An ink whole is the file's spot color, by its name; a tint of it a color like any, as the file has no tints. */
const written = ({ ink, ...swatch }: Swatch) =>
  ink?.tint === 100
    ? { ...swatch, name: ink.name, spot: ink.cmyk ? { cmyk: ink.cmyk } : {} }
    : swatch;

/** A photo's swatches as an Adobe Swatch Exchange file (.ase), for Illustrator, Photoshop and InDesign. */
export function swatchFile(photoId: string): { blob: Blob; name: string } {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const swatches = photo.library?.swatches ?? [];
  if (!swatches.length) throw new Error('This photo has no swatches.');
  return {
    blob: new Blob([new Uint8Array(writeAse(swatches.map(written)))], {
      type: 'application/octet-stream',
    }),
    name: `${stripExtension(photo.name)}.ase`,
  };
}

/** Saves them as that file. */
export async function downloadSwatches(photoId: string) {
  const { blob, name } = swatchFile(photoId);
  await saver().save(blob, name);
}
