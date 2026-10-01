import {
  boundKey,
  getLayerSpec,
  materialize,
  readPath,
  splitPath,
  toolHandles,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  type Frame,
  inGroup,
  inputAt,
  isStepOn,
  type Photo,
  type PhotoResults,
  type Step,
} from '../../../entities/photo';
import { stepHandles } from '../../../features/canvas-handles';
import { quickGroupOf } from '../../../features/presets';

/**
 * A pinned setting that is a place on the photo: a crop or blur frame, or the
 * box of text or a logo. Quick gives it by dragging on the photo.
 */
export type OnPhotoInput = {
  step: Step;
  /** The field it sets. */
  key: string;
  handles: NonNullable<ReturnType<typeof stepHandles>>;
  /** The picture the handles sit on: the step's input for a frame, its result for a box. */
  frame: Frame;
  /**
   * Whether nothing from here on changes the frame, so the handles can sit on
   * the finished photo. A crop can't: it is framed on the photo before it.
   */
  final: boolean;
  /** An oval area, drawn as one. */
  ellipse: boolean;
};

const changesFrame = (step: Step) => {
  const tool = getTool(step.toolId);
  return (
    !!tool &&
    materialize(tool, step).some(
      (layer) => getLayerSpec(layer.kind)?.role === 'geometry',
    )
  );
};

/** The first step of the photo's Quick recipe with a place on the photo pinned. */
export function onPhotoInput(
  photo: Photo,
  results: PhotoResults | undefined,
): OnPhotoInput | null {
  const group = quickGroupOf(photo);
  if (!group) return null;
  for (const [index, step] of photo.steps.entries()) {
    if (
      !inGroup(photo.groups, step, group.id) ||
      !step.knobs ||
      !isStepOn(photo, step)
    ) {
      continue;
    }
    const tool = getTool(step.toolId);
    const path = tool ? toolHandles(tool)?.path : undefined;
    const key = tool && path ? boundKey(tool, path) : undefined;
    if (!tool || !path || key === undefined || !(key in step.knobs)) continue;
    const result = inputAt(photo, results, index + 1);
    const handles = stepHandles(step, false, result);
    if (!handles) continue;
    const frame = handles.type === 'rect';
    const later = photo.steps
      .slice(index + 1)
      .filter((next) => isStepOn(photo, next));
    const [layerId] = splitPath(path);
    return {
      step,
      key,
      handles,
      frame: frame ? inputAt(photo, results, index) : result,
      final: !later.some(changesFrame) && !(frame && changesFrame(step)),
      ellipse:
        frame &&
        readPath(materialize(tool, step), `${layerId}.shape`) === 'ellipse',
    };
  }
  return null;
}
