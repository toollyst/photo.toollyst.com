import type { AreaChange } from '@photo/doc';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';

/** The pointer with an area tool, by what the next shape does to what is selected. */
export const CURSORS: Record<AreaChange, string> = {
  replace: crossCursor(),
  add: crossCursor('M22 18v8M18 22h8'),
  subtract: crossCursor('M18 22h8'),
  intersect: crossCursor('M19 19l6 6M25 19l-6 6'),
};
