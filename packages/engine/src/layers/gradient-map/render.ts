import { gradientMap as mapPixels } from '../../adjust/tones';
import { colorAt, gradientStops } from '../../core/paint-geometry';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { gradientMap } from './spec';

export const renderGradientMap: LayerRenderer<typeof gradientMap.props> = (
  input,
  props,
) => {
  const stops = gradientStops(props.from, props.stops, props.to);
  const colors = new Uint8ClampedArray(256 * 3);
  for (let v = 0; v < 256; v++) {
    const hex = colorAt(stops, (props.reverse ? 255 - v : v) / 255);
    const value = Number.parseInt(hex.slice(1, 7), 16) || 0;
    colors.set([value >> 16, (value >> 8) & 255, value & 255], v * 3);
  }
  return withPixels(input, (data) => mapPixels(data, colors));
};
