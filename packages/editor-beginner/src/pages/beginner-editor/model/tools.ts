import { registerTools, type Tool, tools } from '@photo/editor';

import { AREA_TOOLS } from '../../../features/area-tools';
import { artboardTool } from '../../../features/artboard-tool';
import { BEND_TOOLS } from '../../../features/bend-tools';
import { BLUR_TOOLS } from '../../../features/blur';
import { brushTool } from '../../../features/brush-tool';
import { colorPullTool } from '../../../features/color-pull-tool';
import { colorSamplesTool } from '../../../features/color-samples';
import { colorSpotsTool } from '../../../features/color-spots';
import { cropTool } from '../../../features/crop-tool';
import { curvePickTool } from '../../../features/curve-pick-tool';
import { dimensionTool } from '../../../features/dimension-tool';
import { findWordsTool } from '../../../features/find-words';
import { gradientTool } from '../../../features/gradient-tool';
import { HAND_PATH_TOOLS } from '../../../features/hand-paths';
import { historyBrushTool } from '../../../features/history-brush';
import { lineShapesTool } from '../../../features/line-shapes';
import { LINE_TOOLS } from '../../../features/line-tools';
import { lineWidthTool } from '../../../features/line-width';
import { lutBrowser } from '../../../features/lut-browser';
import { countTool, measureTool } from '../../../features/measure';
import { mockupTool } from '../../../features/mockup';
import { oneLetterTool } from '../../../features/one-letter';
import { paintBucketTool } from '../../../features/paint-bucket';
import { PATH_TOOLS } from '../../../features/path-tools';
import { patternBrushTool } from '../../../features/pattern-brush';
import { perspectiveCropTool } from '../../../features/perspective-crop-tool';
import { perspectiveGridTool } from '../../../features/perspective-grid';
import { photoTextTool } from '../../../features/photo-text';
import { pointColorTool } from '../../../features/point-color-tool';
import { handTool, selectTool } from '../../../features/point-tools';
import { profileBrowser } from '../../../features/profile-browser';
import { RESHAPE_TOOLS } from '../../../features/reshape-tools';
import { RETOUCH_TOOLS } from '../../../features/retouch-tools';
import { shapeBuilderTool } from '../../../features/shape-builder';
import { shapeTool } from '../../../features/shape-tool';
import { sliceTool } from '../../../features/slice-tool';
import { symbolSprayerTool } from '../../../features/symbol-sprayer';
import { nextBoxTool, ontoTool } from '../../../features/text-layout';
import { textTool } from '../../../features/text-tool';
import { threeDTool } from '../../../features/three-d';
import { turnTool } from '../../../features/view-zoom';
import { whiteBalanceTool } from '../../../features/white-balance-tool';

/**
 * The tools of the editor, in the order their tiles and keys show. A new
 * tool is one line here.
 */
export const EDITOR_TOOLS: readonly Tool[] = [
  selectTool,
  handTool,
  turnTool,
  brushTool,
  historyBrushTool,
  patternBrushTool,
  ...PATH_TOOLS,
  ...HAND_PATH_TOOLS,
  lineWidthTool,
  gradientTool,
  paintBucketTool,
  symbolSprayerTool,
  shapeBuilderTool,
  shapeTool,
  lineShapesTool,
  textTool,
  oneLetterTool,
  ontoTool,
  nextBoxTool,
  photoTextTool,
  findWordsTool,
  dimensionTool,
  measureTool,
  countTool,
  colorSamplesTool,
  ...AREA_TOOLS,
  ...RETOUCH_TOOLS,
  ...RESHAPE_TOOLS,
  perspectiveGridTool,
  cropTool,
  perspectiveCropTool,
  artboardTool,
  sliceTool,
  whiteBalanceTool,
  curvePickTool,
  colorPullTool,
  pointColorTool,
  colorSpotsTool,
  ...LINE_TOOLS,
  ...BLUR_TOOLS,
  ...BEND_TOOLS,
  threeDTool,
  mockupTool,
  profileBrowser,
  lutBrowser,
];

// These, unless the distribution registered its own first.
if (!tools().length) registerTools(EDITOR_TOOLS);
