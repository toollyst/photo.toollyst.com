import { boardPart } from '../../../features/board-part';
import {
  gradingPart,
  grayPart,
  lutPart,
  mixerPart,
  pointPart,
} from '../../../features/color-parts';
import { matchPart } from '../../../features/match-part';
import { paintPart } from '../../../features/paint-part';
import { shapePart } from '../../../features/shape-part';
import { sharpenPart } from '../../../features/sharpen-part';
import { textPart } from '../../../features/text-part';
import {
  curvePart,
  levelsPart,
  thresholdPart,
} from '../../../features/tone-parts';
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
  levelsPart,
  curvePart,
  thresholdPart,
  mixerPart,
  pointPart,
  gradingPart,
  grayPart,
  lutPart,
  matchPart,
  sharpenPart,
];

// These, unless the distribution registered its own first.
if (!ownParts().length) registerOwnParts(EDITOR_PARTS);
