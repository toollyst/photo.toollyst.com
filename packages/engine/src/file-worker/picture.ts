import { rawPreview } from '../codecs/raw-preview';
import type { Rect, Size } from '../core/types';

/** The longest and tallest a picture may be. */
export type PictureBox = { width: number; height: number };

/** A picture file read for the screen. */
export type FilePicture = {
  picture: ImageBitmap;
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

/** A picture file decoded, not yet turned: what is drawn from it is. */
class Opened {
  constructor(
    private readonly bitmap: ImageBitmap,
    /** How it is held, when the RAW says so; null: turned already. */
    private readonly orientation: number | null,
    /** How large the photo is, turned. */
    readonly photo: Size,
  ) {}

  /** How large it is, turned. */
  get size(): Size {
    const { width, height } = this.bitmap;
    return isAside(this.orientation)
      ? { width: height, height: width }
      : { width, height };
  }

  /** `part` of it (shares of its size) drawn `size` large. */
  draw(size: Size, part: Rect = WHOLE): OffscreenCanvas {
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.imageSmoothingQuality = 'high';
    const across = size.width / part.width;
    const down = size.height / part.height;
    context.translate(-part.x * across, -part.y * down);
    const [a, b, c, d, e, f] = TURNS[this.orientation ?? 1] ?? AS_IT_IS;
    // From a unit square to the picture's.
    context.transform(
      a * across,
      b * down,
      c * across,
      d * down,
      e * across,
      f * down,
    );
    context.drawImage(this.bitmap, 0, 0, 1, 1);
    return canvas;
  }

  /** The whole of it as it is, handed over when nothing has to be turned. */
  whole(): ImageBitmap {
    if ((this.orientation ?? 1) === 1) return this.bitmap;
    const turned = this.draw(this.size).transferToImageBitmap();
    this.bitmap.close();
    return turned;
  }

  close() {
    this.bitmap.close();
  }
}

const AS_IT_IS = [1, 0, 0, 1, 0, 0] as const;
const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/**
 * Decodes a picture file, a camera RAW (`raw`) by the picture its camera
 * put in it that is at least `least` on its long side. Null when the
 * browser can't read it, or a RAW has no picture.
 */
export async function openPicture(
  file: Blob,
  raw: boolean,
  least: number,
): Promise<Opened | null> {
  const preview = raw ? await rawPreview(file, least) : null;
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
  const { width, height } = preview?.largest ?? bitmap;
  return new Opened(
    bitmap,
    orientation,
    isAside(orientation) ? { width: height, height: width } : { width, height },
  );
}

/** The largest size of this shape that fits a box, never larger than it is. */
export function fitted({ width, height }: Size, box: PictureBox): Size {
  const scale = Math.min(1, box.width / width, box.height / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** What of a picture file is wanted: all of it to fit a box, or its own pixels, a part of them. */
export type PictureWanted = { box: PictureBox } | { part?: Rect };

/**
 * A picture file for the screen, without opening it as a photo: made to
 * fit a box, or in its own pixels (all of them, or a part whose edges are
 * whole pixels). Null as `openPicture`'s.
 */
export async function filePicture(
  file: Blob,
  raw: boolean,
  want: PictureWanted,
): Promise<FilePicture | null> {
  const isSmall = 'box' in want;
  const opened = await openPicture(
    file,
    raw,
    isSmall ? Math.max(want.box.width, want.box.height) : Infinity,
  );
  if (!opened) return null;
  const { photo, size } = opened;
  const part = isSmall ? undefined : want.part;
  if (isSmall ? fitted(size, want.box).width === size.width : !part) {
    return { picture: opened.whole(), photo };
  }
  try {
    const own = part
      ? {
          width: Math.max(1, Math.round(part.width * size.width)),
          height: Math.max(1, Math.round(part.height * size.height)),
        }
      : fitted(size, (want as { box: PictureBox }).box);
    return {
      picture: opened.draw(own, part).transferToImageBitmap(),
      photo,
    };
  } finally {
    opened.close();
  }
}
