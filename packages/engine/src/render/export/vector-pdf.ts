import type { SpotInks } from '../../color/spots';
import { PdfVectors, pdfWrites } from '../../pdf/vectors';
import { deflateOnFiles as deflate } from '../files';
import { cutAmounts } from '../press/ink-pictures';
import { trapOf } from '../press/spot-proof';
import type { PhotoState } from '../state';
import { type PdfX, pdfImage, pdfRgb, rgbaPlanes } from './pdf-file';
import { type VectorWriter, writeVectorFile } from './vector-file';

/*
 * Worker only. The photo as a vector PDF: the vector file loop
 * (`writeVectorFile`) with PDF content (`pdf/vectors.ts`). The picture at
 * the bottom (a plain color when it is all one, JPEG as is when it is a
 * photo, else lossless), the see-through pictures of layers PDF can't keep
 * as vectors (cut to where they draw, lossless with their alpha), and the
 * vectors.
 */

/**
 * Pixels as a lossless image XObject, with its alpha when any shows
 * through: each plane's one stream deflated by a file worker.
 */
async function losslessImage(vectors: PdfVectors, data: ImageData) {
  const { width, height } = data;
  const { rgb, alpha } = rgbaPlanes(data.data);
  const smask = alpha
    ? pdfImage(vectors.file, {
        width,
        height,
        filter: 'FlateDecode',
        colorSpace: 'DeviceGray',
        bytes: await deflate(alpha),
      })
    : undefined;
  return pdfImage(vectors.file, {
    width,
    height,
    filter: 'FlateDecode',
    colorSpace: 'DeviceRGB',
    bytes: await deflate(rgb),
    ...(smask ? { smask } : {}),
  });
}

/** A photo's JPEG bytes, placed as they are (DCTDecode). */
async function jpegOf(canvas: OffscreenCanvas) {
  const blob = await canvas.convertToBlob({
    type: 'image/jpeg',
    quality: 0.92,
  });
  return new Uint8Array(await blob.arrayBuffer());
}

const hex = (value: number) => value.toString(16).padStart(2, '0');

/** PDF content for one file. */
function pdfWriter(
  pdfx?: PdfX,
  ppi?: number,
  inks?: SpotInks,
  trap?: number,
): VectorWriter<string> {
  const vectors = new PdfVectors(pdfx, ppi, inks);
  return {
    async base(base, image) {
      if (base.type === 'color') {
        const [r, g, b, a] = base.rgba;
        const rgb = pdfRgb(`#${hex(r)}${hex(g)}${hex(b)}`) ?? '0 0 0';
        return vectors.color(image, rgb, a / 255);
      }
      const id = base.jpeg
        ? pdfImage(vectors.file, {
            ...image,
            filter: 'DCTDecode',
            colorSpace: 'DeviceRGB',
            bytes: await jpegOf(base.canvas),
          })
        : await losslessImage(vectors, base.data);
      return vectors.picture(id, { x: 0, y: 0, ...image });
    },
    async picture(cut) {
      if (!cut) return '';
      return vectors.picture(await losslessImage(vectors, cut.data()), cut.box);
    },
    inks,
    async ink({ ink, amounts, box }) {
      const id = pdfImage(vectors.file, {
        width: box.width,
        height: box.height,
        filter: 'FlateDecode',
        colorSpace: vectors.resources.inkSpace(ink),
        bytes: await deflate(amounts),
      });
      return vectors.ink(id, box);
    },
    async over(photo) {
      if (!inks || !trap) return [];
      const { pixels, amounts, width, height } = await trapOf(
        photo,
        inks,
        Math.max(1, trap),
      );
      const box = { x: 0, y: 0, width, height };
      const made: string[] = [];
      if (pixels.some((value) => value < 255)) {
        const { rgb } = rgbaPlanes(pixels);
        const id = pdfImage(vectors.file, {
          width,
          height,
          filter: 'FlateDecode',
          colorSpace: 'DeviceRGB',
          bytes: await deflate(rgb),
        });
        made.push(vectors.ink(id, box));
      }
      for (const [ink, each] of amounts.entries()) {
        const cut = cutAmounts(each, width, height);
        if (cut) made.push((await this.ink?.({ ink, ...cut })) ?? '');
      }
      return made;
    },
    vectors: (part, image) => vectors.part(part, image),
    writes: pdfWrites,
    file: (image, marks, pages) => vectors.page(image, marks, pages),
  };
}

/**
 * The photo's last run as a vector PDF, at full size (see `vectorPlan`): a
 * page, or a page per artboard; with `pdfx`, PDF/X-4 for that press; its
 * pages as big as `ppi` makes the pixels, when given; with `inks`, what
 * they mark on plates of their own, going `trap` pixels into what they
 * meet.
 */
export const encodeVectorPdf = (
  photo: PhotoState,
  pdfx?: PdfX,
  ppi?: number,
  inks?: SpotInks,
  trap?: number,
): Promise<Blob> => writeVectorFile(photo, pdfWriter(pdfx, ppi, inks, trap));
