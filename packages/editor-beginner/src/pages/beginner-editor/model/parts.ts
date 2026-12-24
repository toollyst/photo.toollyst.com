import { boardPart } from '../../../features/board-bar';
import { paintPart } from '../../../features/paint-bar';
import { shapePart } from '../../../features/shape-bar';
import { textPart } from '../../../features/text-bar';
import {
  type OwnPart,
  ownParts,
  registerOwnParts,
} from '../../../shared/lib/own-parts';

/** What each kind of thing shows first in the column, the first that takes it. */
export const EDITOR_PARTS: readonly OwnPart[] = [
  textPart,
  shapePart,
  paintPart,
  boardPart,
];

// These, unless the distribution registered its own first.
if (!ownParts().length) registerOwnParts(EDITOR_PARTS);
