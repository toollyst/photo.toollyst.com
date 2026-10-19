import {
  colorBalance as balancePixels,
  isNeutralBalance,
} from '../../adjust/color-balance';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { BALANCE_AXES, type BALANCE_RANGES, type colorBalance } from './spec';

type Props = Parameters<LayerRenderer<typeof colorBalance.props>>[1];

const shiftOf = (props: Props, range: (typeof BALANCE_RANGES)[number]['id']) =>
  Object.fromEntries(
    BALANCE_AXES.map((axis) => [axis.key, props[`${range}${axis.id}`]]),
  ) as { red: number; green: number; blue: number };

export const renderColorBalance: LayerRenderer<typeof colorBalance.props> = (
  input,
  props,
) => {
  const balance = {
    shadows: shiftOf(props, 'shadows'),
    midtones: shiftOf(props, 'midtones'),
    highlights: shiftOf(props, 'highlights'),
    preserveLuminosity: props.preserveLuminosity,
  };
  if (isNeutralBalance(balance)) return input;
  return withPixels(input, (data) => balancePixels(data, balance));
};
