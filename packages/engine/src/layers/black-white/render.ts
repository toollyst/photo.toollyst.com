import { blackWhite as grayPixels } from '../../adjust/channels';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { blackWhite } from './spec';

export const renderBlackWhite: LayerRenderer<typeof blackWhite.props> = (
  input,
  props,
) =>
  withPixels(input, (data) =>
    grayPixels(
      data,
      props,
      props.tint
        ? { hue: props.tintHue, saturation: props.tintSaturation }
        : null,
    ),
  );
