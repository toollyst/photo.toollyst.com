import { PdfVectors, pdfRgb, pdfWrites } from '../../pdf/vectors';
import { cutToDrawn } from '../drawn';
import type { PhotoState } from '../state';
import { basePicture } from './base-picture';
import { type PdfX, pdfImage, rgbaPlanes } from './pdf-file';
import { type VectorWriter, writeVectorFile } from './vector-file';

/*
 * Worker only. The photo as a vector PDF: the vector file loop
 * (`writeVectorFile`) with PDF content (`pdf/vectors.ts`). The picture at
 * the bottom (a plain color when it is all one, JPEG as is when it is a
 * photo, else lossless), the see-through pictures of layers PDF can't keep
 * as vectors (cut to where they draw, lossless with their alpha), and the
 * vectors.
 */

/** Bytes compressed as PDF's FlateDecode reads them (zlib). */
async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Pixels as a lossless image XObject, with its alpha when any shows through. */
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
function pdfWriter(pdfx?: PdfX): VectorWriter<string> {
  const vectors = new PdfVectors(pdfx);
  return {
    async base(bitmap, sourceType) {
      const image = { width: bitmap.width, height: bitmap.height };
      const base = basePicture(bitmap, sourceType);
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
    async picture(bitmap) {
      const cut = cutToDrawn(bitmap);
      if (!cut) return '';
      const { box } = cut;
      const data = cut.context.getImageData(0, 0, box.width, box.height);
      return vectors.picture(await losslessImage(vectors, data), box);
    },
    vectors: (part, image) => vectors.part(part, image),
    writes: pdfWrites,
    file: (image, marks, pages) => vectors.page(image, marks, pages),
  };
}

/**
 * The photo's last run as a vector PDF, at full size (see `vectorPlan`): a
 * page, or a page per artboard; with `pdfx`, PDF/X-4 for that press.
 */
export const encodeVectorPdf = (
  photo: PhotoState,
  pdfx?: PdfX,
): Promise<Blob> => writeVectorFile(photo, pdfWriter(pdfx));
