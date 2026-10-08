import { colorStats, matchColors } from '../../core/color-match';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { match } from './spec';

/** Longer side of the copy a photo's colors are counted on: plenty for averages. */
const COUNTED = 256;

/** A small copy's pixels, so the numbers are the same in a preview and at full size. */
function smallPixels(picture: ImageBitmap) {
  const scale = Math.min(1, COUNTED / Math.max(picture.width, picture.height));
  const width = Math.max(1, Math.round(picture.width * scale));
  const height = Math.max(1, Math.round(picture.height * scale));
  const [, context] = createCanvas(width, height);
  context.drawImage(picture, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

export const renderMatch: LayerRenderer<typeof match.props> = (
  input,
  props,
  context,
) => {
  const [canvas, ctx] = createCanvas(input.width, input.height);
  ctx.drawImage(input, 0, 0);
  const picture = props.photos[0] ? context.photo(props.photos[0]) : null;
  if (!picture) return canvas;
  const reference = colorStats(smallPixels(picture), props.keepWhites);
  const own = colorStats(smallPixels(input), props.keepWhites);
  if (!reference || !own) return canvas;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  matchColors(image.data, own, reference, {
    light: props.light / 100,
    color: props.color / 100,
    ignoreExtremes: props.keepWhites,
  });
  ctx.putImageData(image, 0, 0);
  return canvas;
};
