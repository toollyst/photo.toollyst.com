import { blurCanvas } from '../../render/blur';
import { withinRegion } from '../../render/region';
import type { LayerRenderer } from '../define';
import type { blur } from './spec';

export const renderBlur: LayerRenderer<typeof blur.props> = (input, props) => {
  const radius = (Math.min(input.width, input.height) * props.radius) / 100;
  return withinRegion(input, blurCanvas(input, radius), props);
};
