import { movesColor, pointColorFunction } from '../../adjust/point-color';
import { applyBakedRgb, bakeRgb } from '../../color/transform';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { pointColor } from './spec';

export const renderPointColor: LayerRenderer<typeof pointColor.props> = (
  input,
  props,
) =>
  movesColor(props)
    ? withPixels(input, (data) =>
        applyBakedRgb(data, bakeRgb(pointColorFunction(props), 3)),
      )
    : input;
