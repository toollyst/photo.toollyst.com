import { threshold as thresholdPixels } from '../../adjust/tones';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { threshold } from './spec';

export const renderThreshold: LayerRenderer<typeof threshold.props> = (
  input,
  props,
) => withPixels(input, (data) => thresholdPixels(data, props.level));
