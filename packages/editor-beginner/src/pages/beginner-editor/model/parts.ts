import { inpaintPart, patchPart } from '../../../features/area-work';
import { blurPart } from '../../../features/blur';
import { boardPart } from '../../../features/board-part';
import { borderPart } from '../../../features/border-part';
import {
  gradingPart,
  grayPart,
  lutPart,
  mixerPart,
  pointPart,
} from '../../../features/color-parts';
import { colorizePart } from '../../../features/color-spots';
import { dimensionPart } from '../../../features/dimension-tool';
import { fewColorsPart } from '../../../features/few-colors';
import { gradientPart, meshPart } from '../../../features/gradient-tool';
import { graphPart } from '../../../features/graph-part';
import { lensPart } from '../../../features/lens-part';
import { copyPart } from '../../../features/linked-copy';
import { matchPart } from '../../../features/match-part';
import { clipPart } from '../../../features/motion';
import { livePaintPart } from '../../../features/paint-bucket';
import { paintPart } from '../../../features/paint-part';
import { pathPart } from '../../../features/path-tools';
import { repeatPart } from '../../../features/repeat-part';
import { reshapePart } from '../../../features/reshape-tools';
import {
  blemishPart,
  dustPart,
  redEyePart,
} from '../../../features/retouch-tools';
import { shapePart } from '../../../features/shape-part';
import { sharpenPart } from '../../../features/sharpen-part';
import { skyPart } from '../../../features/sky';
import { symbolsPart } from '../../../features/symbol-sprayer';
import { textPart } from '../../../features/text-part';
import {
  curvePart,
  levelsPart,
  thresholdPart,
} from '../../../features/tone-parts';
import { wideAnglePart } from '../../../features/wide-angle-part';
import {
  type OwnPart,
  ownParts,
  registerOwnParts,
} from '../../../shared/lib/own-parts';

/** What each kind of thing shows first in the column, the first that takes it. */
export const EDITOR_PARTS: readonly OwnPart[] = [
  textPart,
  shapePart,
  pathPart,
  gradientPart,
  colorizePart,
  meshPart,
  graphPart,
  dimensionPart,
  livePaintPart,
  clipPart,
  copyPart,
  symbolsPart,
  repeatPart,
  paintPart,
  skyPart,
  boardPart,
  borderPart,
  levelsPart,
  curvePart,
  thresholdPart,
  fewColorsPart,
  mixerPart,
  pointPart,
  gradingPart,
  grayPart,
  lutPart,
  matchPart,
  sharpenPart,
  lensPart,
  wideAnglePart,
  blurPart,
  inpaintPart,
  patchPart,
  reshapePart,
  blemishPart,
  dustPart,
  redEyePart,
];

// These, unless the distribution registered its own first.
if (!ownParts().length) registerOwnParts(EDITOR_PARTS);
