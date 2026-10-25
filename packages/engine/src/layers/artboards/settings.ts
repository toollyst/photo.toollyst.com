import type { Artboard } from '../../core/types';
import type { PropsOf } from '../../schema';
import type { artboards } from './spec';

/** The pages the output saves as, in pixels of this picture: a preview's are smaller (both engines). */
export const artboardsOf = (
  props: PropsOf<typeof artboards.props>,
  scale: number,
): Artboard[] =>
  props.boards.map((board) => ({
    ...board,
    x: board.x * scale,
    y: board.y * scale,
    width: board.width * scale,
    height: board.height * scale,
  }));
