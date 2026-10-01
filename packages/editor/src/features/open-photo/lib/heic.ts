import { editableSize, type Size } from '@photo/engine';
import { cdnConfig } from '../../../shared/config/cdn';
import { canvasToBlob } from '../../../shared/lib/image';

/*
 * HEIC photos open as JPEG: the engine and every tool then treat them like
 * any other photo, and "same as original" saves a JPEG, which is what people
 * converting iPhone photos want.
 */

const QUALITY = 0.92;

type HeicTo = (args: {
  blob: Blob;
  type: string;
  quality?: number;
}) => Promise<Blob>;

export type ConvertedHeic = {
  blob: Blob;
  /** Set when the photo was too large for this device and was scaled down. */
  original?: Size;
};

/**
 * Safari decodes HEIC itself; other browsers throw here. iPhones cap a canvas
 * far below a 48 MP photo, so it is drawn at the largest size that fits.
 */
async function decodeNatively(file: Blob): Promise<ConvertedHeic | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    const size = editableSize(bitmap);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is not available');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const scaled = size.width !== bitmap.width;
    return {
      blob: await canvasToBlob(canvas, 'image/jpeg', QUALITY),
      original: scaled
        ? { width: bitmap.width, height: bitmap.height }
        : undefined,
    };
  } finally {
    bitmap.close();
  }
}

let decoder: Promise<HeicTo> | null = null;

/** The libheif decoder, loaded from the CDN the first time it's needed. */
function loadDecoder(): Promise<HeicTo> {
  decoder ??= import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ cdnConfig.heicDecoder
  ).then(
    (module: { heicTo: HeicTo }) => module.heicTo,
    (error: unknown) => {
      // Let a later photo try again, e.g. after the connection comes back.
      decoder = null;
      throw error;
    },
  );
  return decoder;
}

export async function heicToJpeg(file: Blob): Promise<ConvertedHeic> {
  const native = await decodeNatively(file);
  if (native) return native;
  const heicTo = await loadDecoder();
  return {
    blob: await heicTo({ blob: file, type: 'image/jpeg', quality: QUALITY }),
  };
}
