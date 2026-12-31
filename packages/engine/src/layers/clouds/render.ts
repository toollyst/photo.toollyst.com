import { rgbOfHex } from '../../core/color/color-space';
import { clouds as drawClouds } from '../../filters/render';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { clouds } from './spec';

export const renderClouds: LayerRenderer<typeof clouds.props> = (
  input,
  props,
) =>
  withPixels(input, (data, width, height) =>
    drawClouds(data, width, height, {
      ...props,
      from: rgbOfHex(props.from),
      to: rgbOfHex(props.to),
    }),
  );
