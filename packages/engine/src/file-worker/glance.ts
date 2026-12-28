import { rawPreview } from '../codecs/raw-preview';
import type { Size } from '../core/types';

/** The longest and tallest a glance's small picture may be. */
export type GlanceBox = { width: number; height: number };

/** What a picture file looks like without opening it. */
export type Glance = {
  /** The picture made small: as large as fits the box asked for, never larger than it is. */
  small: Blob;
  /** How large that is. */
  size: Size;
  /** How large the photo is; for a camera RAW, as its own picture says: about. */
  photo: Size;
};

/** How an Orientation turns a picture: a canvas transform from its unit square. */
const TURNS: Record<number, [number, number, number, number, number, number]> =
  {
    2: [-1, 0, 0, 1, 1, 0],
    3: [-1, 0, 0, -1, 1, 1],
    4: [1, 0, 0, -1, 0, 1],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, 1, 0],
    7: [0, -1, -1, 0, 1, 1],
    8: [0, -1, 1, 0, 0, 1],
  };

const isAside = (orientation: number | null) =>
  orientation !== null && orientation > 4;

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
  const preview = raw
    ? await rawPreview(file, Math.max(box.width, box.height))
    : null;
  if (raw && !preview) return null;
  const orientation = preview?.orientation ?? null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(
      preview?.picture ?? file,
      // The RAW says how the camera was held, whatever its picture says.
      orientation === null ? {} : { imageOrientation: 'none' },
    );
  } catch {
    return null;
  }
  try {
    const turned = ({ width, height }: Size): Size =>
      isAside(orientation)
        ? { width: height, height: width }
        : { width, height };
    const own = turned(bitmap);
    const scale = Math.min(1, box.width / own.width, box.height / own.height);
    const size = {
      width: Math.max(1, Math.round(own.width * scale)),
      height: Math.max(1, Math.round(own.height * scale)),
    };
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.imageSmoothingQuality = 'high';
    const [a, b, c, d, e, f] = TURNS[orientation ?? 1] ?? [1, 0, 0, 1, 0, 0];
    // From a unit square to the small picture's.
    context.setTransform(
      a * size.width,
      b * size.height,
      c * size.width,
      d * size.height,
      e * size.width,
      f * size.height,
    );
    context.drawImage(bitmap, 0, 0, 1, 1);
    const small = await canvas.convertToBlob({
      type: 'image/webp',
      quality: 0.82,
    });
    return {
      small,
      size,
      photo: preview ? turned(preview.largest) : own,
    };
  } finally {
    bitmap.close();
  }
}
