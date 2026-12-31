import { colorStats, matchColors } from '../../core/color/color-match';
import { FULL_RECT } from '../../core/place/geometry';
import type { Rect } from '../../core/types';
import { createCanvas } from '../../render/canvas';
import { partPixels } from '../../render/screen/past-edges';
import type { LayerRenderer, RenderContext } from '../define';
import { referenceOf } from './reference';
import type { match } from './spec';

/** Longer side of the copy a photo's colors are counted on: plenty for averages. */
const COUNTED = 256;

/**
 * A small copy's pixels of the `area` (0–1) of a picture, so the numbers
 * are the same in a preview and at full size.
 */
function smallPixels(picture: ImageBitmap | OffscreenCanvas, area: Rect) {
  const x = area.x * picture.width;
  const y = area.y * picture.height;
  const across = Math.max(1, area.width * picture.width);
  const down = Math.max(1, area.height * picture.height);
  const scale = Math.min(1, COUNTED / Math.max(across, down));
  const width = Math.max(1, Math.round(across * scale));
  const height = Math.max(1, Math.round(down * scale));
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, x, y, across, down, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/** The same of an area a crop may have cut off, as the photo has it. */
async function measured(
  input: ImageBitmap,
  area: Rect,
  beyond: RenderContext['beyond'],
) {
  const cut = await partPixels(input, area, beyond);
  if (!cut) return smallPixels(input, area);
  const [part, context] = createCanvas(cut.width, cut.height);
  const pixels = context.createImageData(cut.width, cut.height);
  pixels.data.set(cut.data);
  context.putImageData(pixels, 0, 0);
  const small = smallPixels(part, FULL_RECT);
  part.width = 0;
  return small;
}

export const renderMatch: LayerRenderer<typeof match.props> = async (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  ctx.drawImage(input, 0, 0);
  const picture = referenceOf(props.photos, context.photo);
  if (!picture && !props.neutralize) return canvas;
  const own = colorStats(
    await measured(input, props.area, context.beyond),
    props.keepWhites,
  );
  const taken = picture
    ? colorStats(smallPixels(picture, props.referenceArea), props.keepWhites)
    : own;
  if (!taken || !own) return canvas;
  // Neutral: the colors centered on grey, the reference's spread and light kept.
  const reference = props.neutralize
    ? { ...taken, mean: [taken.mean[0], 0, 0] as typeof taken.mean }
    : taken;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  matchColors(image.data, own, reference, {
    light: props.light / 100,
    color: props.color / 100,
    ignoreExtremes: props.keepWhites,
  });
  ctx.putImageData(image, 0, 0);
  return canvas;
};
