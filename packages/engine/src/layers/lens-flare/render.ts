import { rgbOfHex } from '../../core/color/color-space';
import { lensFlare as drawFlare, type FlareLens } from '../../filters/render';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { lensFlare } from './spec';

export const renderLensFlare: LayerRenderer<typeof lensFlare.props> = (
  input,
  props,
) =>
  withPixels(input, (data, width, height) =>
    drawFlare(data, width, height, {
      x: props.x / 100,
      y: props.y / 100,
      brightness: props.brightness,
      lens: props.lens as FlareLens,
      color: rgbOfHex(props.color),
    }),
  );
