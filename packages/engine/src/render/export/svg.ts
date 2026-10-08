import type { Size } from '../../core/types';
import {
  colorMarkup,
  imageMarkup,
  partMarkup,
  svgDocument,
  svgIds,
} from '../../svg/vectors';
import { createCanvas } from '../canvas';
import { cropToDrawn } from '../drawn';
import type { PhotoState } from '../state';
import { type VectorWriter, writeVectorFile } from './vector-file';

/*
 * Worker only. Download as SVG: the vector file loop (`writeVectorFile`)
 * with SVG marks. The picture at the bottom, the see-through pictures of
 * layers SVG can't keep as vectors (cut to where they draw), and the
 * vectors (`partMarkup`), text as outlines.
 */

function pixelsOf(bitmap: ImageBitmap) {
  const [canvas, context] = createCanvas(bitmap.width, bitmap.height);
  context.drawImage(bitmap, 0, 0);
  return {
    canvas,
    data: context.getImageData(0, 0, canvas.width, canvas.height),
  };
}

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
  const { canvas, data } = pixelsOf(bitmap);
  const pixels = new Uint32Array(data.data.buffer);
  const first = pixels[0];
  let uniform = true;
  let opaque = true;
  for (let index = 0; index < data.data.length; index += 4) {
    if (data.data[index + 3] < 255) opaque = false;
    if (uniform && pixels[index / 4] !== first) uniform = false;
    if (!uniform && !opaque) break;
  }
  const image: Size = { width: canvas.width, height: canvas.height };
  if (uniform) {
    const [r, g, b, a] = data.data;
    return a ? colorMarkup(image, `#${hex(r)}${hex(g)}${hex(b)}`, a / 255) : '';
  }
  const type =
    opaque && sourceType !== 'image/png' ? 'image/jpeg' : 'image/png';
  const blob = await canvas.convertToBlob({ type, quality: 0.92 });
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

/** SVG marks for one file; ids (gradients, clips) are unique within it. */
function svgWriter(): VectorWriter<string> {
  const ids = svgIds();
  return {
    base: baseMarkup,
    picture: pictureMarkup,
    vectors: (part, image) => partMarkup(part, image, ids),
    file: (image, marks) =>
      new Blob([svgDocument(image, marks)], { type: 'image/svg+xml' }),
  };
}

/** The photo's last run as an SVG file, at full size (see `vectorPlan`). */
export const encodeSvg = (photo: PhotoState): Promise<Blob> =>
  writeVectorFile(photo, svgWriter());
