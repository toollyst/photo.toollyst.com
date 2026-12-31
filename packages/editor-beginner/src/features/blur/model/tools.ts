import { type HeldTool, usePhotoStore } from '@photo/editor';
import { BrushIcon, FocusIcon, MapPinPlusIcon, SplineIcon } from 'lucide-react';

import {
  BLUR_BRUSH,
  BLUR_FOCUS,
  BLUR_LINES,
  BLUR_PINS,
  placedBlur,
} from '../../../shared/model/stage/blur';
import { FocusBrushOptions, FocusBrushRow } from '../ui/brush-options';
import { BrushStage } from '../ui/brush-stage';
import { FocusStage } from '../ui/focus-stage';
import { LineStage } from '../ui/line-stage';
import { PinStage } from '../ui/pin-stage';
import { FocusRow, LineRow, PinRow } from '../ui/tool-rows';
import { TOOL_NAMES } from './names';

const selectedOn = (photoId: string) =>
  JSON.stringify(usePhotoStore.getState().photos[photoId]?.selection);

/** What was selected as a tool was taken: it is for that blur alone. */
let taken: string | undefined;

/** A tool of a blur selected that is of one way: its button is with that blur's values. */
const forBlur = (method: string) =>
  ({
    kind: 'held',
    group: 'color',
    keys: [],
    on: 'selected',
    fits: (photoId: string) => !!placedBlur(photoId, method),
    onTake: (photoId: string) => {
      taken = selectedOn(photoId);
    },
    stays: (photoId: string) => selectedOn(photoId) === taken,
  }) as const;

export const blurFocusTool: HeldTool = {
  ...forBlur('depth'),
  id: BLUR_FOCUS,
  name: TOOL_NAMES.focus,
  icon: FocusIcon,
  Stage: FocusStage,
  Row: FocusRow,
};

export const blurBrushTool: HeldTool = {
  ...forBlur('depth'),
  id: BLUR_BRUSH,
  name: TOOL_NAMES.brush,
  icon: BrushIcon,
  Stage: BrushStage,
  Options: FocusBrushOptions,
  Row: FocusBrushRow,
};

export const blurPinsTool: HeldTool = {
  ...forBlur('field'),
  id: BLUR_PINS,
  name: TOOL_NAMES.pins,
  icon: MapPinPlusIcon,
  Stage: PinStage,
  Row: PinRow,
};

export const blurLinesTool: HeldTool = {
  ...forBlur('path'),
  id: BLUR_LINES,
  name: TOOL_NAMES.lines,
  icon: SplineIcon,
  Stage: LineStage,
  Row: LineRow,
};

export const BLUR_TOOLS: readonly HeldTool[] = [
  blurFocusTool,
  blurBrushTool,
  blurPinsTool,
  blurLinesTool,
];
