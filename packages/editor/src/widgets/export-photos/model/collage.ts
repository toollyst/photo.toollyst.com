import type { CollageSettings } from '@photo/doc';
import type { Size } from '@photo/engine';

import { collageFiles, type MakeHow } from '../../../features/print-photos';
import { putMadePhoto } from '../../../features/works';
import type { Smaller } from '../../../shared/lib/smaller';
import { photoOf } from './photo-of';

/** Photos laid out in one new photo, or as many as the layout needs, put where the person is. */
export async function collagePhotos(
  ids: readonly string[],
  settings: CollageSettings,
  how: Omit<MakeHow, 'photoOf'> = {},
): Promise<{
  photos: { id: string; name: string; size: Size }[];
  smaller?: Smaller;
}> {
  const { files, smaller } = await collageFiles(
    ids,
    // Its pixels are kept as they are.
    { ...settings, format: 'png' },
    { photoOf, ...how },
  );
  const photos = [];
  for (const { name, blob } of files) {
    how.signal?.throwIfAborted();
    photos.push(await putMadePhoto({ blob, name, merged: null, file: null }));
  }
  return { photos, ...(smaller ? { smaller } : {}) };
}
