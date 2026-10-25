import { openedKindOf, renderEngine } from '@photo/engine';

import { canvasToBlob } from '../../../shared/lib/image';

/*
 * Picture files the browser can't decode: TIFF (Photoshop's and
 * Lightroom's hand-over format) and OpenEXR (32-bit and HDR work). The
 * engine reads them at their own depth (`renderEngine.decodePicture`: the
 * render worker, its Deflate pieces inflated by the file workers, never on
 * this thread), their colors brought into the working space. A file of
 * more than 8 bits a sample opens as itself, which the 32-bit engine reads
 * at that depth when it decodes the photo (docs/high-bit-pipeline.md, P7);
 * an 8-bit one as a PNG. The bits the file had go with it (`bits`).
 */

const TIFF_TYPES = ['image/tiff', 'image/tif', 'image/x-tiff'];

/** OpenEXR's types; systems often give none, so its name says. */
const EXR_TYPES = ['image/x-exr', 'image/aces'];

export function isTiff(file: File): boolean {
  return TIFF_TYPES.includes(file.type) || /\.tiff?$/i.test(file.name);
}

export function isExr(file: File): boolean {
  return EXR_TYPES.includes(file.type) || /\.exr$/i.test(file.name);
}

/** A picture file the engine decodes, not the browser. */
export const isDecodedHere = (file: File) => isTiff(file) || isExr(file);

/** Types by kind, for a file the system gave none (OpenEXR often). */
const TYPES = { tiff: 'image/tiff', exr: 'image/x-exr' } as const;

/** The file with its type, said by its first bytes when it has none: the same bytes, not a copy. */
async function typed(file: Blob): Promise<Blob> {
  if (file.type) return file;
  const kind = openedKindOf(
    new Uint8Array(await file.slice(0, 4).arrayBuffer()),
  );
  const type = kind === 'tiff' || kind === 'exr' ? TYPES[kind] : '';
  return type ? file.slice(0, file.size, type) : file;
}

/**
 * A file the engine decoded, as the picture the photo opens with (the file
 * itself when it is deeper than 8 bits, else a PNG), the bits a sample it
 * had, and what of it did not come in (an OpenEXR's other parts).
 */
export async function decodedToPng(file: Blob): Promise<{
  blob: Blob;
  bits: number;
  skipped?: string[];
  original?: undefined;
}> {
  const image = await renderEngine.decodePicture(file);
  const skipped = image.skipped ? { skipped: image.skipped } : {};
  if (image.bits > 8) {
    return { blob: await typed(file), bits: image.bits, ...skipped };
  }
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas to read the picture onto.');
  // The bytes were handed over: drawn as they are, not copied.
  context.putImageData(
    new ImageData(image.data, image.width, image.height),
    0,
    0,
  );
  return {
    blob: await canvasToBlob(canvas, 'image/png'),
    bits: image.bits,
    ...skipped,
  };
}
