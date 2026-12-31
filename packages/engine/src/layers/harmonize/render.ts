import {
  harmonize as harmonized,
  harmonyGains,
  harmonyStats,
} from '../../filters/composite';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { harmonize } from './spec';

/** Longer side of the copies the colors are counted on: plenty for averages. */
const COUNTED = 256;

/** A small copy's pixels, so a preview counts as the full size does. */
function small(picture: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, COUNTED / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const [, context] = createCanvas(w, h);
  context.drawImage(picture, 0, 0, w, h);
  return { data: context.getImageData(0, 0, w, h).data, w, h };
}

/** Off a layer there is no background to match: the input as it is. */
export const renderHarmonize: LayerRenderer<typeof harmonize.props> = (
  input,
  props,
  { under },
) => {
  if (!under) return input;
  const subject = small(input, input.width, input.height);
  const background = small(under, input.width, input.height);
  const isLight = props.how === 'light';
  const stats = harmonyStats(
    subject.data,
    background.data,
    subject.w,
    subject.h,
  );
  const strength = props.strength / 100;
  const gains =
    isLight && strength > 0
      ? harmonyGains(
          subject.data,
          background.data,
          subject.w,
          subject.h,
          strength,
        )
      : null;
  return withPixels(input, (data) =>
    harmonized(
      data,
      isLight ? null : stats,
      {
        strength,
        brightness: props.brightness,
        saturation: props.saturation,
        cyanRed: props.cyanRed,
        magentaGreen: props.magentaGreen,
        yellowBlue: props.yellowBlue,
      },
      gains,
    ),
  );
};
