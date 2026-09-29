import { cdnConfig } from '@/src/shared/config/cdn';
import { canvasToBlob } from '@/src/shared/lib/image';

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

/** Safari decodes HEIC itself; other browsers throw here. */
async function decodeNatively(file: Blob): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    return await canvasToBlob(canvas, 'image/jpeg', QUALITY);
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

export async function heicToJpeg(file: Blob): Promise<Blob> {
  const native = await decodeNatively(file);
  if (native) return native;
  const heicTo = await loadDecoder();
  return heicTo({ blob: file, type: 'image/jpeg', quality: QUALITY });
}
