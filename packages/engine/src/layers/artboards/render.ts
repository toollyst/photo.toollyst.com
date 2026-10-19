import type { LayerRenderer } from '../define';
import type { artboards } from './spec';

/** Hands on the pages, in pixels of this picture (a preview is smaller). */
export const renderArtboards: LayerRenderer<typeof artboards.props> = (
  input,
  props,
  context,
) => {
  const { scale } = context;
  context.artboards = props.boards.map((board) => ({
    ...board,
    x: board.x * scale,
    y: board.y * scale,
    width: board.width * scale,
    height: board.height * scale,
  }));
  return input;
};
