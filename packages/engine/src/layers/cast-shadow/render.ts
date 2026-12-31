import { rgbOfHex } from '../../core/color/color-space';
import { castShadow as cast } from '../../filters/composite';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { castShadow } from './spec';

/** Off a layer the picture covers everything: it is left as it is. */
export const renderCastShadow: LayerRenderer<typeof castShadow.props> = (
  input,
  props,
  { under },
) => {
  if (!under || props.darkness <= 0) return input;
  const short = Math.min(input.width, input.height);
  const [r, g, b] = rgbOfHex(props.color);
  return withPixels(input, (data, width, height) =>
    cast(data, width, height, {
      angle: props.angle,
      length: props.length / 100,
      softness: (props.softness / 100) * short,
      opacity: props.darkness / 100,
      fade: props.fade / 100,
      color: [r, g, b],
    }),
  );
};
