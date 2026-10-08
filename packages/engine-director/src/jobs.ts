import {
  atStrength,
  isLookOnly,
  materialize,
  photoRefs,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { BOARD_TOOL, isStepOn } from './read';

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
 * look. With the photo's `steps`, a clipping mask carries what it clips by
 * (`clipJobs`); `seen` are the ids already being resolved, so clips that
 * name each other end.
 */
export function jobOf(
  photo: Pick<PhotoDocument, 'groups'> & Partial<Pick<PhotoDocument, 'steps'>>,
  step: Step,
  seen: ReadonlySet<string> = new Set(),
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
  const clips: Record<string, StepJob[]> = {};
  if (photo.steps) {
    const own = new Set([...seen, step.id]);
    for (const layer of layers) {
      const by = layer.props.maskLayer;
      if (layer.props.mask !== 'layer' || typeof by !== 'string') continue;
      if (!by || own.has(by) || by in clips) continue;
      const jobs = clipJobs(
        { steps: photo.steps, groups: photo.groups },
        by,
        new Set([...own, by]),
      );
      if (jobs.length) clips[by] = jobs;
    }
  }
  return {
    id: step.id,
    enabled: isStepOn(photo, step),
    ...(board ? { board } : {}),
    ...(board && photo.groups[board]?.adjusts ? { boardFrom: 'below' } : {}),
    layers:
      strength !== undefined && strength < 100 && isLookOnly(layers)
        ? atStrength(layers, strength / 100)
        : layers,
    ...(Object.keys(clips).length ? { clips } : {}),
  };
}

/**
 * What a clip by `id` draws: a step on its own, or a whole layer (its
 * group id, or its own step's id) as a board. Shown even when hidden: a
 * layer can be only a clip. Empty when there is no such step or layer.
 */
export function clipJobs(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
  seen: ReadonlySet<string> = new Set([id]),
): StepJob[] {
  const step = photo.steps.find((each) => each.id === id);
  const groupId =
    step?.toolId === BOARD_TOOL ? step.groupId : step ? undefined : id;
  const group = groupId ? photo.groups[groupId] : undefined;
  if (group?.board) {
    const groups = { ...photo.groups, [group.id]: { ...group, enabled: true } };
    const parent = group.parentId ? groups[group.parentId] : undefined;
    if (parent) groups[parent.id] = { ...parent, enabled: true };
    const shown = { steps: photo.steps, groups };
    return photo.steps
      .filter((each) => each.groupId === group.id)
      .map((each) =>
        jobOf(
          shown,
          each.toolId === BOARD_TOOL ? { ...each, enabled: true } : each,
          seen,
        ),
      );
  }
  if (!step) return [];
  const { board: _board, boardFrom: _from, ...job } = jobOf(photo, step, seen);
  return [{ ...job, enabled: true }];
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
