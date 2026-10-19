import {
  type InkShift,
  isNeutralSelective,
  SELECTIVE_COLORS,
  selectiveColor as shiftPixels,
} from '../../adjust/selective-color';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { SELECTIVE_INKS, type selectiveColor } from './spec';

export const renderSelectiveColor: LayerRenderer<
  typeof selectiveColor.props
> = (input, props) => {
  const colors = Object.fromEntries(
    SELECTIVE_COLORS.map((color) => [
      color,
      Object.fromEntries(
        SELECTIVE_INKS.map((ink) => [ink.key, props[`${color}${ink.id}`]]),
      ) as InkShift,
    ]),
  );
  const settings = { colors, relative: props.method !== 'absolute' };
  if (isNeutralSelective(settings)) return input;
  return withPixels(input, (data) => shiftPixels(data, settings));
};
