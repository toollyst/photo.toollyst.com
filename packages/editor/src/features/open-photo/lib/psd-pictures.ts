import {
  deepLayerFloats,
  deepMaskFloats,
  eightBit,
  maskAlpha,
  type PsdFile,
  type PsdPicture,
  type PsdPixels,
  type PsdSmart,
  psdInOwnColors,
  psdLutBytes,
  psdPixelBits,
} from '@photo/doc';
import {
  LUT_FILE_TYPE,
  psdColorReader,
  psdFacts,
  renderEngine,
  type Size,
} from '@photo/engine';

import type { AgPsd } from '../../../shared/lib/ag-psd';
import { decodedToPng } from './decoded-file';

/*
 * The pixels of a Photoshop file as files, for the assets its layers draw
 * (see doc `psdPixels`), and its color lookups' tables. An 8-bit file's
 * are PNG files; a 16- or 32-bit file's layers and masks keep their own
 * precision as float TIFFs, the layers' colors brought from the file's
 * profile (32 bits: linear light) into the working space, as the app keeps
 * its pixels (docs/high-bit-pipeline.md, P2).
 */

/** Where a Photoshop file's header says its color mode. */
const MODE_AT = 24;
/** Lab, as the header numbers it. */
const LAB = 9;

/** How much more than the file the library may read into: a file that says it holds more is broken, or made to fill the memory. */
const MOST = 64;
const LEAST = 2 * 1024 ** 3;

/**
 * A file with layers, its layers as the library reads them (`readPsd`) and
 * their colors as the file has them. The file's own picture is left out:
 * the engine reads that (`filePicture`).
 */
export async function readPsdFile(
  library: AgPsd,
  bytes: ArrayBuffer,
  options: { skipLinkedFilesData: boolean },
): Promise<PsdFile> {
  const file = new Uint8Array(bytes);
  const facts = psdFacts(file);
  if (!facts) throw new Error('This is not a Photoshop file.');
  // A mode the library turns away is read as one of as many channels.
  const view = new DataView(bytes);
  const mode = view.getUint16(MODE_AT);
  view.setUint16(MODE_AT, facts.libraryMode);
  let psd: PsdFile;
  try {
    psd = library.readPsd(bytes, {
      ...options,
      useImageData: true,
      skipThumbnail: true,
      skipCompositeImageData: true,
      totalMemoryLimit: Math.max(LEAST, MOST * bytes.byteLength),
    });
  } finally {
    view.setUint16(MODE_AT, mode);
  }
  // A Lab file's colors are named in Lab: only its gradients are mixed so.
  const read =
    psdColorReader(file) ?? (mode === LAB ? (rgb) => [...rgb] : null);
  if (!facts.ownColors) return read ? psdInOwnColors(psd, [], read) : psd;
  return psdInOwnColors(
    psd,
    await renderEngine.psdLayers(new Blob([bytes])),
    read,
  );
}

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
 * A picture `psdPixels` listed, as a file: a layer's in its box, a mask
 * over the whole file (16 and 32 bits: float TIFFs at their precision,
 * the layer's colors from `profile`, the file's ICC profile), the file a
 * smart object holds (its own picture: a picture's bytes, a Photoshop
 * file's composite), a color lookup's table
 * (`LUT_FILE_TYPE`). Null for a smart object's file or a .cube that
 * doesn't read.
 */
export async function pictureFile(
  psd: PsdFile,
  picture: PsdPicture,
  profile?: Uint8Array,
): Promise<Blob | null> {
  if (picture.kind === 'smart') return smartFile(picture.smart);
  if (picture.kind === 'pattern') {
    const { bounds, data } = picture.pattern;
    const size = { width: bounds.w, height: bounds.h };
    return png(new Uint8ClampedArray(data), size, { x: 0, y: 0 }, size);
  }
  if (picture.kind === 'lut') {
    const bytes = psdLutBytes(picture);
    return bytes
      ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type: LUT_FILE_TYPE })
      : null;
  }
  if (picture.kind === 'layer') {
    const { layer, box } = picture;
    const pixels = layer.imageData as PsdPixels;
    const at = { x: (layer.left ?? 0) - box.x, y: (layer.top ?? 0) - box.y };
    const bits = psdPixelBits(pixels);
    if (bits > 8) {
      return renderEngine.writeFloatFile({
        width: box.width,
        height: box.height,
        data: deepLayerFloats(pixels, at, box),
        ...(profile && !pixels.done ? { profile } : {}),
        // Photoshop's 32 bits are linear light.
        ...(bits === 32 && !pixels.done ? { linear: true } : {}),
      });
    }
    return png(eightBit(pixels), pixels, at, box);
  }
  const { mask } = picture;
  const pixels = mask.imageData as PsdPixels;
  if (psdPixelBits(pixels) > 8) {
    const file = { width: psd.width, height: psd.height };
    return renderEngine.writeFloatFile({
      ...file,
      samples: 1,
      data: deepMaskFloats(
        pixels,
        { x: mask.left ?? 0, y: mask.top ?? 0 },
        file,
        (mask.defaultColor ?? 0) / 255,
      ),
    });
  }
  return png(
    maskAlpha(pixels),
    pixels,
    { x: mask.left ?? 0, y: mask.top ?? 0 },
    { width: psd.width, height: psd.height },
    mask.defaultColor ?? 0,
  );
}

/** The file's own picture (every layer drawn together), in the working space, as a PNG file. */
export const filePicture = (bytes: ArrayBuffer): Promise<Blob> =>
  decodedToPng(new Blob([bytes])).then(({ blob }) => blob);

/** The key of a file's `index`th alpha channel among its parts. */
export const channelKey = (index: number) => `channel:${index}`;

/** One 8-bit plane as a PNG: black, as opaque as the plane is light. */
export function channelFile(plane: Uint8Array, size: Size): Promise<Blob> {
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let p = 0; p < plane.length; p++) data[p * 4 + 3] = plane[p];
  return png(data, size, { x: 0, y: 0 }, size);
}

/** The picture of a file a smart object holds; null when it doesn't read, or the file was saved without one. */
async function smartFile({ data, type }: PsdSmart): Promise<Blob | null> {
  const bytes = new Uint8Array(data);
  if (type !== 'psd') return new Blob([bytes], { type });
  return psdFacts(bytes)?.pictured
    ? filePicture(bytes.buffer).catch(() => null)
    : null;
}
