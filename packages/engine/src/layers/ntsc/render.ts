import { ntscColors } from '../../filters/video';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { ntsc } from './spec';

/* Worker only. */
export const renderNtsc: LayerRenderer<typeof ntsc.props> = (input) =>
  withPixels(input, (data) => data.set(ntscColors(data)));
