import { emboss, findEdges, oilPaint, solarize } from '../../filters/stylize';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { stylize } from './spec';

export const renderStylize: LayerRenderer<typeof stylize.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) => {
    const picture = { data: Uint8ClampedArray.from(data), width, height };
    switch (props.method) {
      case 'edges':
        return data.set(findEdges(picture));
      case 'solarize':
        return data.set(solarize(picture));
      case 'oil':
        return data.set(oilPaint(picture, props.brush * scale));
      default:
        return data.set(
          emboss(picture, props.angle, props.height * scale, props.amount),
        );
    }
  });
