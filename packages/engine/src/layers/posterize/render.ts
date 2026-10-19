import { posterize as posterizePixels } from '../../adjust/tones';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { posterize } from './spec';

export const renderPosterize: LayerRenderer<typeof posterize.props> = (
  input,
  props,
) => withPixels(input, (data) => posterizePixels(data, props.levels));
