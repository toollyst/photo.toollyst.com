import { deinterlace as deinterlacePixels } from '../../filters/video';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { deinterlace } from './spec';

/*
 * Worker only. Lines are the picture's own: a preview's smaller copy has
 * fewer of them, so the field there is near what the full size drops.
 */
export const renderDeinterlace: LayerRenderer<typeof deinterlace.props> = (
  input,
  props,
) =>
  withPixels(input, (data, width, height) =>
    data.set(deinterlacePixels(data, width, height, props.field, props.fill)),
  );
