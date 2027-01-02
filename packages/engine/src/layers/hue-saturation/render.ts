import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import {
  hueSaturationColor,
  hueSaturationOf,
  isNeutralHueSaturation,
} from './color';
import type { hueSaturation } from './spec';

export const renderHueSaturation: LayerRenderer<typeof hueSaturation.props> = (
  input,
  props,
) => {
  const settings = hueSaturationOf(props);
  if (isNeutralHueSaturation(settings)) return input;
  return withPixels(input, (data) => {
    // Pictures have runs of one color: the last one's answer is kept.
    let last = -1;
    let out = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const packed = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (packed !== last) {
        last = packed;
        out = hueSaturationColor(
          [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255],
          settings,
        );
      }
      // The array rounds and clamps.
      data[i] = out[0] * 255;
      data[i + 1] = out[1] * 255;
      data[i + 2] = out[2] * 255;
    }
  });
};
