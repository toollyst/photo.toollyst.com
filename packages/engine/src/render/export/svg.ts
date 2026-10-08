import type { LayerData, Size } from '../../core/types';
import { getLayerSpec } from '../../layers';
import { layerSchema } from '../../layers/define';
import { isOutlineProblem, type TextOutline } from '../../layers/text/outline';
import { outlineText } from '../../layers/text/outline-fonts';
import { normalizeProps } from '../../schema';
import { type SvgPart, svgPlan } from '../../svg/plan';
import {
  clippedMarkup,
  groupMarkup,
  type SvgIds,
  svgDocument,
  svgIds,
  vectorMarkup,
} from '../../svg/vectors';
import { reading } from '../cache';
import { createCanvas } from '../canvas';
import { computeBoard, computeWith, pixelsAt } from '../pipeline';
import { NO_SETTINGS, type Node, type PhotoState, type Work } from '../state';
import { baseMarkup, pictureMarkup } from '../svg';

/*
 * Worker only. Download as SVG: the photo's last run as an SVG file (see
 * `svgPlan`).
 */

/** Steps `start`–`end` (one step or a whole board) on a clear picture, cut to what they draw. */
async function svgPicture(
  photo: PhotoState,
  part: Extract<SvgPart, { type: 'picture' }>,
  image: Size,
  work: Work,
): Promise<string> {
  const [blank] = createCanvas(image.width, image.height);
  const clear: Node = {
    bitmap: blank.transferToImageBitmap(),
    settings: NO_SETTINGS,
  };
  const jobs = photo.jobs.slice(part.start, part.end + 1);
  try {
    const computed = await reading([clear.bitmap], () =>
      jobs[0].board
        ? computeBoard(clear, jobs, work, 1)
        : computeWith(clear, jobs[0], work, 1),
    );
    try {
      return await pictureMarkup(computed.bitmap);
    } finally {
      if (computed.bitmap !== clear.bitmap) computed.bitmap.close();
    }
  } finally {
    clear.bitmap.close();
  }
}

type VectorPart = Exclude<SvgPart, { type: 'picture' }>;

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

/** The photo's last run as an SVG file, at full size (see `svgPlan`). */
export async function encodeSvg(photo: PhotoState): Promise<Blob> {
  const work: Work = { live: () => !photo.dropped, status: () => {} };
  const plan = svgPlan(photo.jobs);
  const base = await pixelsAt(photo, plan.base, work);
  return reading([base.bitmap], async () => {
    const image = { width: base.bitmap.width, height: base.bitmap.height };
    const ids = svgIds();
    const parts = [await baseMarkup(base.bitmap, photo.sourceType)];
    for (const part of plan.parts) {
      if (part.type === 'picture') {
        parts.push(await svgPicture(photo, part, image, work));
        continue;
      }
      const vectors = await svgVectors(part, image, ids);
      parts.push(
        vectors ??
          (await svgPicture(
            photo,
            part.type === 'vector'
              ? { type: 'picture', start: part.index, end: part.index }
              : { type: 'picture', start: part.start, end: part.end },
            image,
            work,
          )),
      );
    }
    return new Blob([svgDocument(image, parts)], { type: 'image/svg+xml' });
  });
}
