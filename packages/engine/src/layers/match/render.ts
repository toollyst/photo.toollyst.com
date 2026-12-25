import { colorStats, matchColors } from '../../core/color-match';
import type { Rect } from '../../core/types';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { referenceOf } from './reference';
import type { match } from './spec';

/** Longer side of the copy a photo's colors are counted on: plenty for averages. */
const COUNTED = 256;

/**
 * A small copy's pixels of the `area` (0–1) of a picture, so the numbers
 * are the same in a preview and at full size.
 */
function smallPixels(picture: ImageBitmap, area: Rect) {
  const x = Math.max(0, area.x) * picture.width;
  const y = Math.max(0, area.y) * picture.height;
  const across = Math.max(
    1,
    Math.min(1, area.x + area.width) * picture.width - x,
  );
  const down = Math.max(
    1,
    Math.min(1, area.y + area.height) * picture.height - y,
  );
  const scale = Math.min(1, COUNTED / Math.max(across, down));
  const width = Math.max(1, Math.round(across * scale));
  const height = Math.max(1, Math.round(down * scale));
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, x, y, across, down, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

export const renderMatch: LayerRenderer<typeof match.props> = (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  ctx.drawImage(input, 0, 0);
  const picture = referenceOf(props.photos, context.photo);
  if (!picture && !props.neutralize) return canvas;
  const own = colorStats(smallPixels(input, props.area), props.keepWhites);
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
