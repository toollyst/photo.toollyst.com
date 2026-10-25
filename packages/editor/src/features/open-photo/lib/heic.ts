import { editableSize, openedKindOf, type Size } from '@photo/engine';
import { cdnConfig } from '../../../shared/config/cdn';
import { canvasToBlob, isHeic } from '../../../shared/lib/image';
import { decodedToPng } from './decoded-file';

/*
 * HEIC photos open as JPEG: the engine and every tool then treat them like
 * any other photo, and "same as original" saves a JPEG, which is what people
 * converting iPhone photos want. A HEIC or AVIF of more than 8 bits (a
 * phone's 10-bit photo, HDR) is read by the engine at its depth instead
 * (docs/high-bit-pipeline.md, P2), and keeps its bits.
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
  /** Bits a sample the file had, when more than 8. */
  bits?: number;
};

/** Enough of a HEIF file's start to hold its `meta` box, which says its depth. */
const HEAD = 1 << 20;

/** A HEIC or AVIF of more than 8 bits: the engine reads it (`openedKindOf`). */
async function isDeep(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer());
  return openedKindOf(head) === 'heif';
}

/**
 * A HEIC or AVIF file as the picture the photo opens with: at its own
 * depth by the engine (its decoder from the CDN, in the render worker)
 * when it has more than 8 bits, else (or when that decoder can't load) as
 * before: HEIC as JPEG, AVIF as it is, which the browser decodes.
 */
export async function heifToPicture(file: File): Promise<ConvertedHeic> {
  if (await isDeep(file)) {
    try {
      const { blob, bits } = await decodedToPng(file);
      return { blob, bits };
    } catch {
      // At 8 bits, as before.
    }
  }
  return isHeic(file) ? heicToJpeg(file) : { blob: file };
}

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

async function heicToJpeg(file: Blob): Promise<ConvertedHeic> {
  const native = await decodeNatively(file);
  if (native) return native;
  const heicTo = await loadDecoder();
  return {
    blob: await heicTo({ blob: file, type: 'image/jpeg', quality: QUALITY }),
  };
}
