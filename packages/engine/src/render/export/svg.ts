import type { LayerData, Size } from '../../core/types';
import { getLayerSpec } from '../../layers';
import { layerSchema } from '../../layers/define';
import { isOutlineProblem, type TextOutline } from '../../layers/text/outline';
import { outlineText } from '../../layers/text/outline-fonts';
import { normalizeProps } from '../../schema';
import {
  clippedMarkup,
  colorMarkup,
  groupMarkup,
  imageMarkup,
  type SvgIds,
  svgDocument,
  svgIds,
  vectorMarkup,
} from '../../svg/vectors';
import { createCanvas } from '../canvas';
import { cropToDrawn } from '../drawn';
import type { PhotoState } from '../state';
import {
  type VectorPart,
  type VectorWriter,
  writeVectorFile,
} from './vector-file';

/*
 * Worker only. Download as SVG: the vector file loop (`writeVectorFile`)
 * with SVG marks. The picture at the bottom, the see-through pictures of
 * layers SVG can't keep as vectors (cut to where they draw), and the
 * vectors, text as outlines.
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

/**
 * A vector part as SVG; its text as outlines, loaded here. Null when some
 * text could not be outlined (its font's files did not load, a letter it
 * lacks): the part then goes in as a picture.
 */
async function svgVectors(
  part: VectorPart,
  image: Size,
  ids: SvgIds,
): Promise<string | null> {
  const layers = part.type === 'vector' ? [part.layer] : part.layers;
  const marks: string[] = [];
  // A clipped vector's mask goes around it; what is in it draws unmasked.
  const unmasked = (layer: LayerData) =>
    part.clip && part.type === 'vector'
      ? { ...layer, props: { ...layer.props, mask: 'none' } }
      : layer;
  for (const each of layers) {
    const layer = unmasked(each);
    let text: TextOutline | undefined;
    if (layer.kind === 'text') {
      const props = normalizedProps(layer);
      const outline = props ? await outlineText(props, image) : null;
      if (!outline || isOutlineProblem(outline)) return null;
      text = outline;
    }
    marks.push(vectorMarkup(layer.kind, layer.props, image, ids, text) ?? '');
  }
  const body =
    part.type === 'vector'
      ? (marks[0] ?? '')
      : groupMarkup(part.opacity, marks);
  return part.clip ? clippedMarkup(part.clip, body, image, ids) : body;
}

/** A layer's props with every one filled in, as its renderer gets them. */
function normalizedProps(layer: LayerData) {
  const spec = getLayerSpec(layer.kind);
  return spec
    ? (normalizeProps(layerSchema(spec), layer.props) as Record<
        string,
        unknown
      >)
    : null;
}

/** SVG marks for one file; ids (gradients, clips) are unique within it. */
function svgWriter(): VectorWriter<string> {
  const ids = svgIds();
  return {
    base: baseMarkup,
    picture: pictureMarkup,
    vectors: (part, image) => svgVectors(part, image, ids),
    file: (image, marks) =>
      new Blob([svgDocument(image, marks)], { type: 'image/svg+xml' }),
  };
}

/** The photo's last run as an SVG file, at full size (see `svgPlan`). */
export const encodeSvg = (photo: PhotoState): Promise<Blob> =>
  writeVectorFile(photo, svgWriter());
