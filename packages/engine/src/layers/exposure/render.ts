import { exposePixels, isNeutralExposure } from '../../adjust/exposure';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { exposure } from './spec';

export const renderExposure: LayerRenderer<typeof exposure.props> = (
  input,
  props,
) =>
  isNeutralExposure(props)
    ? input
    : withPixels(input, (data) => exposePixels(data, props));
