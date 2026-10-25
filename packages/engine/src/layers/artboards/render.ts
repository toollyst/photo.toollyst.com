import type { LayerRenderer } from '../define';
import { artboardsOf } from './settings';
import type { artboards } from './spec';

/** Hands on the pages, in pixels of this picture (a preview is smaller). */
export const renderArtboards: LayerRenderer<typeof artboards.props> = (
  input,
  props,
  context,
) => {
  context.artboards = artboardsOf(props, context.scale);
  return input;
};
