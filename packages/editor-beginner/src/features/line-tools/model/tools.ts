import {
  LENS_TOOL,
  type Step,
  WIDE_ANGLE_TOOL,
  wideAngleStep,
} from '@photo/doc';
import { type HeldTool, msg, type Photo, usePhotoStore } from '@photo/editor';
import { PencilRulerIcon } from 'lucide-react';

import {
  PERSPECTIVE_LINES,
  WIDE_LINES,
} from '../../../shared/model/tools/line-tools';
import { PerspectiveLinesStage, WideLinesStage } from '../ui/line-stages';

/**
 * Lines drawn along walls and the horizon: the photo's perspective is set
 * so they stand upright or lie level. Its button is with the photo's
 * values, which stay in the column.
 */
const perspectiveLinesTool: HeldTool = {
  kind: 'held',
  id: PERSPECTIVE_LINES,
  name: msg('Perspective lines'),
  group: 'color',
  icon: PencilRulerIcon,
  keys: [],
  on: 'photo',
  frames: LENS_TOOL,
  Stage: PerspectiveLinesStage,
};

/** The wide angle correction in hand: the layer selected, or the photo's own. */
function wideOf(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  return { photo, step: photo && wideAngleStep(photo) };
}
const isSelected = ({ selection }: Photo, step: Step) =>
  selection.kind === 'step' && selection.stepId === step.id;

/**
 * Lines drawn along what a wide angle lens bent, on the picture it took:
 * they come out straight, level or upright. Its button is with the
 * correction's values.
 */
const wideLinesTool: HeldTool = {
  kind: 'held',
  id: WIDE_LINES,
  name: msg('Wide angle lines'),
  group: 'color',
  icon: PencilRulerIcon,
  keys: [],
  on: 'selected',
  frames: WIDE_ANGLE_TOOL,
  Stage: WideLinesStage,
  fits: (photoId) => !!wideOf(photoId).step,
  // Its values, with what a line becomes, are beside it.
  onTake: (photoId) => {
    const { photo, step } = wideOf(photoId);
    if (step && !isSelected(photo, step)) {
      usePhotoStore
        .getState()
        .select(photoId, { kind: 'step', stepId: step.id });
    }
  },
  stays: (photoId) => {
    const { photo, step } = wideOf(photoId);
    return !!step && isSelected(photo, step);
  },
};

export const LINE_TOOLS: readonly HeldTool[] = [
  perspectiveLinesTool,
  wideLinesTool,
];
