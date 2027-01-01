import type { PhotoRef } from './photo-sources';

/**
 * What the file beside a photo is called: `.xmp` in place of the photo's
 * ending (IMG_1.xmp, as Adobe's programs look for a camera RAW's), or after
 * it (IMG_1.jpg.xmp, as darktable and digiKam do for any file).
 */
export type SidecarName = 'instead' | 'after';

/**
 * The `.xmp` beside a remembered photo, where other programs read what is
 * said of it. Only a device that may write beside the person's files has
 * them; the photo itself is never written.
 */
export interface Sidecars {
  /** What is in it; null when there is none, or the photo is gone. */
  read(ref: PhotoRef, name: SidecarName): Promise<string | null>;
  /** Writes it whole, in place of the one there was. Throws, saying why, when it can't be. */
  write(ref: PhotoRef, name: SidecarName, text: string): Promise<void>;
}
