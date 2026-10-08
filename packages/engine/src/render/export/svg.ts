import type { Piece } from '../../core/pieces';
import type { Size } from '../../core/types';
import {
  colorMarkup,
  imageMarkup,
  partMarkup,
  svgDocument,
  svgIds,
} from '../../svg/vectors';
import { cropToDrawn } from '../drawn';
import type { SvgPage } from '../protocol';
import type { PhotoState } from '../state';
import { basePicture } from './base-picture';
import { type VectorWriter, writeVectorFile } from './vector-file';

/*
 * Worker only. Download as SVG: the vector file loop (`writeVectorFile`)
 * with SVG marks. The picture at the bottom, the see-through pictures of
 * layers SVG can't keep as vectors (cut to where they draw), and the
 * vectors (`partMarkup`), text as outlines.
 */

async function base64Of(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  const chunk = 0x8000;
  for (let at = 0; at < bytes.length; at += chunk) {
    text += String.fromCharCode(...bytes.subarray(at, at + chunk));
  }
  return btoa(text);
}

const hex = (value: number) => value.toString(16).padStart(2, '0');

/**
 * The picture under everything: a plain color when it is all one (a blank
 * canvas), else the picture, as JPEG when it is opaque and not from a PNG.
 */
async function baseMarkup(
  bitmap: ImageBitmap,
  sourceType: string,
): Promise<string> {
  const base = basePicture(bitmap, sourceType);
  const image: Size = { width: bitmap.width, height: bitmap.height };
  if (base.type === 'color') {
    const [r, g, b, a] = base.rgba;
    return a ? colorMarkup(image, `#${hex(r)}${hex(g)}${hex(b)}`, a / 255) : '';
  }
  const type = base.jpeg ? 'image/jpeg' : 'image/png';
  const blob = await base.canvas.convertToBlob({ type, quality: 0.92 });
  return imageMarkup(
    { type, base64: await base64Of(blob) },
    0,
    0,
    image.width,
    image.height,
  );
}

/** A see-through picture, cut to where it draws; nothing when it draws nothing. */
async function pictureMarkup(bitmap: ImageBitmap): Promise<string> {
  const cut = await cropToDrawn(bitmap);
  if (!cut) return '';
  const { x, y, width, height } = cut.box;
  return imageMarkup(
    { type: 'image/png', base64: await base64Of(cut.png) },
    x,
    y,
    width,
    height,
  );
}

/**
 * SVG marks for one design; ids (gradients, clips) are unique within it.
 * A file per page, each the same marks seen through its page.
 */
function svgWriter(): VectorWriter<string, SvgPage[]> {
  const ids = svgIds();
  return {
    base: baseMarkup,
    picture: pictureMarkup,
    vectors: (part, image) => partMarkup(part, image, ids),
    file: (image, marks, pages) =>
      pages.map((page: Piece) => ({
        ...(page.name === undefined ? {} : { name: page.name }),
        blob: new Blob([svgDocument(image, marks, page)], {
          type: 'image/svg+xml',
        }),
      })),
  };
}

/**
 * The photo's last run as SVG, at full size (see `vectorPlan`): one file,
 * or one per artboard.
 */
export const encodeSvg = (photo: PhotoState): Promise<SvgPage[]> =>
  writeVectorFile(photo, svgWriter());
