import { gray601, gradientMap as mapPixels } from '../../adjust/tones';
import { noiseRamp } from '../../core/paint/noise-gradient';
import { gradientStops } from '../../core/paint/paint-geometry';
import { mapSmooth } from '../../core/paint/smooth-gradient';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { noiseGradientOf } from '../noise-gradient';
import type { gradientMap } from './spec';

export const renderGradientMap: LayerRenderer<typeof gradientMap.props> = (
  input,
  props,
) => {
  const noise = noiseGradientOf(props);
  if (!noise) {
    return withPixels(input, (data, width) =>
      mapSmooth(
        data,
        width,
        (r, g, b) => {
          const gray = gray601(r, g, b) / 255;
          return props.reverse ? 1 - gray : gray;
        },
        gradientStops(props.from, props.stops, props.to, props.between),
      ),
    );
  }
  // A noise gradient's ramp (its colors, not its transparency).
  const ramp = noiseRamp(noise);
  const colors = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const at = (props.reverse ? 255 - v : v) * 4;
    colors.set(ramp.subarray(at, at + 3), v * 3);
  }
  return withPixels(input, (data) => mapPixels(data, colors));
};
