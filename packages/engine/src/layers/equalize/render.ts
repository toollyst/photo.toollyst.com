import { equalize as equalizePixels } from '../../adjust/tones';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { equalize } from './spec';

export const renderEqualize: LayerRenderer<typeof equalize.props> = (
  input,
  props,
) =>
  props.amount > 0
    ? withPixels(input, (data) => equalizePixels(data, props.amount / 100))
    : input;
