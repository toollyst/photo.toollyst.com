import {
  editableSize,
  type Glance,
  type GlanceBox,
  renderEngine,
  type Size,
} from '@photo/engine';

import { discardPhoto } from '../../../entities/photo';
import { isDecodedHere, readPhotoFile } from '../../../features/open-photo';
import { isHeic, isRaw } from '../../../shared/lib/image';

/** What a file looks like, and the size it opens at when this device edits it smaller. */
export type FileLook = Glance & { smaller?: { from: Size; to: Size } };

/** The files opened whole for a look: one at a time, each may fill the memory. */
let opening: Promise<unknown> = Promise.resolve();

/** A file the browser can't draw and no camera put a picture in: opened as a photo, made small, and let go. */
async function openedLook(file: File, box: GlanceBox): Promise<FileLook> {
  const { photo, original } = await readPhotoFile(file);
  try {
    const { width, height, blob } = photo.source;
    const glance = await renderEngine.glance(blob, box);
    if (!glance) throw new Error('The file is no picture.');
    return {
      ...glance,
      photo: { width, height },
      ...(original
        ? { smaller: { from: original, to: { width, height } } }
        : {}),
    };
  } finally {
    discardPhoto(photo);
  }
}

/**
 * A look at a photo file, small, for a grid: read without opening it, a
 * camera RAW by the picture its camera put in it. Those that can't be
 * looked at so (HEIC, TIFF, OpenEXR, a RAW with no picture) are opened, one
 * at a time. Throws when it is no picture.
 */
export async function lookAt(file: File, box: GlanceBox): Promise<FileLook> {
  if (!isHeic(file) && !isDecodedHere(file)) {
    const glance = await renderEngine.glance(file, box, isRaw(file));
    if (glance) {
      const to = editableSize(glance.photo);
      return to.width === glance.photo.width
        ? glance
        : { ...glance, photo: to, smaller: { from: glance.photo, to } };
    }
    if (!isRaw(file)) throw new Error('The file is no picture.');
  }
  const look = opening.then(() => openedLook(file, box));
  opening = look.catch(() => {});
  return look;
}
