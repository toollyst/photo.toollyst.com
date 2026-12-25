import { applyPresence, isNeutralPresence } from '../../adjust/presence';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { presence } from './spec';

export const renderPresence: LayerRenderer<typeof presence.props> = (
  input,
  props,
  { part },
) => {
  if (isNeutralPresence(props)) return input;
  return withPixels(input, (data, width, height) =>
    applyPresence(data, width, height, props, part?.whole),
  );
};
