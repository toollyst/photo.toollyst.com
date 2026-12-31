import { gradientMap as mapPixels } from '../../adjust/tones';
import { noiseRamp } from '../../core/paint/noise-gradient';
import { colorAt, gradientStops } from '../../core/paint/paint-geometry';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { noiseGradientOf } from '../noise-gradient';
import type { gradientMap } from './spec';

export const renderGradientMap: LayerRenderer<typeof gradientMap.props> = (
  input,
  props,
) => {
  const stops = gradientStops(props.from, props.stops, props.to);
  const noise = noiseGradientOf(props);
  // A noise gradient's ramp (its colors, not its transparency).
  const ramp = noise ? noiseRamp(noise) : null;
  const colors = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const at = props.reverse ? 255 - v : v;
    if (ramp) {
      colors.set(ramp.subarray(at * 4, at * 4 + 3), v * 3);
      continue;
    }
    const hex = colorAt(stops, at / 255);
    const value = Number.parseInt(hex.slice(1, 7), 16) || 0;
    colors.set([value >> 16, (value >> 8) & 255, value & 255], v * 3);
  }
  return withPixels(input, (data) => mapPixels(data, colors));
};
