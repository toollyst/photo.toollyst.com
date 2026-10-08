import {
  atStrength,
  isLookOnly,
  materialize,
  photoRefs,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { isStepOn } from './read';

/** Other photos these steps read, e.g. the photos in a collage. */
export function stepRefs(steps: Step[]): string[] {
  return steps.flatMap((step) => {
    const tool = step.enabled ? getTool(step.toolId) : undefined;
    return tool ? photoRefs(materialize(tool, step)) : [];
  });
}

/**
 * A step as the render worker sees it. `enabled` is false when it or its
 * group is bypassed. A group's strength dials down the steps that are only a
 * look.
 */
export function jobOf(
  photo: Pick<PhotoDocument, 'groups'>,
  step: Step,
): StepJob {
  const tool = getTool(step.toolId);
  if (!tool) return { id: step.id, enabled: false, layers: [] };
  const layers = materialize(tool, step);
  // A recipe's strength reaches the layers inside it too.
  const group = step.groupId ? photo.groups[step.groupId] : undefined;
  const strength =
    group?.strength ??
    (group?.parentId ? photo.groups[group.parentId]?.strength : undefined);
  const board =
    step.groupId && photo.groups[step.groupId]?.board ? step.groupId : null;
  return {
    id: step.id,
    enabled: isStepOn(photo, step),
    ...(board ? { board } : {}),
    ...(board && photo.groups[board]?.adjusts ? { boardFrom: 'below' } : {}),
    layers:
      strength !== undefined && strength < 100 && isLookOnly(layers)
        ? atStrength(layers, strength / 100)
        : layers,
  };
}

/** The photo's steps as the render worker runs them, in order. */
export const jobsOf = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) =>
  photo.steps.map((step) => jobOf(photo, step));

/**
 * Whether the photo draws vector artwork (a shape or a path) that an SVG
 * file keeps as vectors, so saving it as SVG is worth offering.
 */
export const drawsVectors = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) =>
  jobsOf(photo).some(
    (job) =>
      job.enabled &&
      job.layers.some(
        (layer) => layer.kind === 'shape' || layer.kind === 'path',
      ),
  );
