import {
  eightBit,
  maskAlpha,
  type PsdFile,
  type PsdPicture,
  type PsdPixels,
  type PsdSmart,
  psdLutBytes,
} from '@photo/doc';
import { LUT_FILE_TYPE, type PsdPlanes, type Size } from '@photo/engine';

import type { AgPsd } from '../../../shared/lib/ag-psd';

/*
 * The pixels of a Photoshop file as PNG files, for the assets its layers
 * draw (see doc `psdPixels`), and its color lookups' tables.
 */

/** Bytes drawn at `at` on a clear picture `size`, after `background` (alpha 0–255) everywhere. */
function png(
  data: Uint8ClampedArray,
  pixels: Size,
  at: { x: number; y: number },
  size: Size,
  background = 0,
): Promise<Blob> {
  const canvas = new OffscreenCanvas(size.width, size.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This device can’t draw a canvas.');
  if (background) {
    context.fillStyle = `rgba(0, 0, 0, ${background / 255})`;
    context.fillRect(0, 0, size.width, size.height);
  }
  context.putImageData(
    new ImageData(new Uint8ClampedArray(data), pixels.width, pixels.height),
    at.x,
    at.y,
  );
  return canvas.convertToBlob({ type: 'image/png' });
}

/**
 * A picture `psdPixels` listed, as a PNG file: a layer's in its box, a
 * mask over the whole file, the file a smart object holds (its own
 * picture: a picture's bytes, a Photoshop file's composite, read with
 * `library`), a color lookup's table (`LUT_FILE_TYPE`). Null for a smart
 * object's file or a .cube that doesn't read.
 */
export async function pictureFile(
  psd: PsdFile,
  picture: PsdPicture,
  library: AgPsd,
): Promise<Blob | null> {
  if (picture.kind === 'smart') return smartFile(picture.smart, library);
  if (picture.kind === 'lut') {
    const bytes = psdLutBytes(picture);
    return bytes
      ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type: LUT_FILE_TYPE })
      : null;
  }
  if (picture.kind === 'layer') {
    const { layer, box } = picture;
    const pixels = layer.imageData as PsdPixels;
    return png(
      eightBit(pixels),
      pixels,
      { x: (layer.left ?? 0) - box.x, y: (layer.top ?? 0) - box.y },
      box,
    );
  }
  const { mask } = picture;
  const pixels = mask.imageData as PsdPixels;
  return png(
    maskAlpha(pixels),
    pixels,
    { x: mask.left ?? 0, y: mask.top ?? 0 },
    { width: psd.width, height: psd.height },
    mask.defaultColor ?? 0,
  );
}

/** The file's own picture (every layer drawn together), as a PNG file. */
export function compositeFile(psd: PsdFile): Promise<Blob> | null {
  const pixels = psd.imageData;
  if (!pixels) return null;
  return png(eightBit(pixels), pixels, { x: 0, y: 0 }, pixels);
}

/** The key of a file's `index`th alpha channel among its parts. */
export const channelKey = (index: number) => `channel:${index}`;

/** One 8-bit plane as a PNG: black, as opaque as the plane is light. */
export function channelFile(plane: Uint8Array, size: Size): Promise<Blob> {
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let p = 0; p < plane.length; p++) data[p * 4 + 3] = plane[p];
  return png(data, size, { x: 0, y: 0 }, size);
}

/**
 * The file's own picture from its planes (gray or RGB, with its
 * transparency), as a PNG; null for other modes.
 */
export function planesFile(planes: PsdPlanes): Promise<Blob> | null {
  const { color, transparency, width, height } = planes;
  const gray = color.length === 1 && planes.mode === 1;
  if (!gray && planes.mode !== 3) return null;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    for (let c = 0; c < 3; c++) data[p * 4 + c] = color[gray ? 0 : c][p];
    data[p * 4 + 3] = transparency ? transparency[p] : 255;
  }
  return png(data, planes, { x: 0, y: 0 }, planes);
}

/** The picture of a file a smart object holds; null when it doesn't read. */
async function smartFile(
  { data, type }: PsdSmart,
  library: AgPsd,
): Promise<Blob | null> {
  if (type !== 'psd') return new Blob([new Uint8Array(data)], { type });
  try {
    const inner = library.readPsd(new Uint8Array(data).buffer, {
      useImageData: true,
      skipThumbnail: true,
      skipLinkedFilesData: true,
      skipLayerImageData: true,
    });
    return compositeFile(inner);
  } catch {
    return null;
  }
}
