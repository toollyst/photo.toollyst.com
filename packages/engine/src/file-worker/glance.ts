import type { Size } from '../core/types';
import { fitted, openPicture, type PictureBox } from './picture';

/** The longest and tallest a glance's small picture may be. */
export type GlanceBox = PictureBox;

/** What a picture file looks like without opening it. */
export type Glance = {
  /** The picture made small: as large as fits the box asked for, never larger than it is. */
  small: Blob;
  /** How large that is. */
  size: Size;
  /** How large the photo is; for a camera RAW, as its own picture says: about. */
  photo: Size;
};

/**
 * A look at a picture file (`raw`: a camera RAW, by the picture the camera
 * put in it): made small, and how large it is. Null when the browser can't
 * read it, or a RAW has no picture.
 */
export async function glanceAt(
  file: Blob,
  box: GlanceBox,
  raw: boolean,
): Promise<Glance | null> {
  const opened = await openPicture(file, raw, Math.max(box.width, box.height));
  if (!opened) return null;
  try {
    const size = fitted(opened.size, box);
    const small = await opened.draw(size).convertToBlob({
      type: 'image/webp',
      quality: 0.82,
    });
    return { small, size, photo: opened.photo };
  } finally {
    opened.close();
  }
}
