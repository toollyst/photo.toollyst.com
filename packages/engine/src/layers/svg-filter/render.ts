import { applySvgFilter } from '../../filters/svg-filter';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { svgFilter } from './spec';

export const renderSvgFilter: LayerRenderer<typeof svgFilter.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) => {
    data.set(
      applySvgFilter(data, width, height, props.filter, {
        scale: props.unit * scale,
        originX: props.originX,
        originY: props.originY,
      }),
    );
  });
