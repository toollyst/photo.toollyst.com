import {
  atStrength,
  getLayerSpec,
  hasHeavyLayer,
  isLookOnly,
  layerKindOf,
  materialize,
  type PresetStep,
  photoRefs,
  type StepJob,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step, StepGroup } from './document';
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
 * (`aloneJobs`); `seen` are the ids already being resolved, so clips that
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
      const jobs = aloneJobs({ steps: photo.steps, groups: photo.groups }, by, {
        seen: new Set([...own, by]),
      });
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

/** A job drawn on its own, not as part of a board. */
export const loose = ({
  board: _board,
  boardFrom: _from,
  ...job
}: StepJob): StepJob => job;

/** A manual layer's step as it draws at full strength, without its mask. */
const unmixed = (step: Step): Step =>
  layerKindOf(step.toolId)
    ? {
        ...step,
        values: {
          ...step.values,
          opacity: 100,
          blend: 'source-over',
          mask: 'none',
        },
      }
    : step;

/** The groups with `group`, and the recipe it is in, shown. */
function shownGroups(
  groups: PhotoDocument['groups'],
  group: StepGroup,
): PhotoDocument['groups'] {
  const shown = { ...groups, [group.id]: { ...group, enabled: true } };
  const parent = group.parentId ? groups[group.parentId] : undefined;
  if (parent) shown[parent.id] = { ...parent, enabled: true };
  return shown;
}

/**
 * What one layer draws on its own: a step, or a whole layer (its group id,
 * or its own step's id). Shown even when hidden: a layer can be only a
 * clip. As a clip takes it, a layer draws as a board (with its own
 * opacity, blend and mask) and a step as it mixes; `unmixed`, as a bake
 * or a copy takes it, a layer's contents draw loose and a manual layer's
 * step at full strength without its mask. Empty when there is no such
 * step or layer, or nothing on it.
 */
export function aloneJobs(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
  {
    unmixed: bare = false,
    seen = new Set([id]),
  }: { unmixed?: boolean; seen?: ReadonlySet<string> } = {},
): StepJob[] {
  const step = photo.steps.find((each) => each.id === id);
  const groupId =
    step?.toolId === BOARD_TOOL ? step.groupId : step ? undefined : id;
  const group = groupId ? photo.groups[groupId] : undefined;
  if (group?.board) {
    const shown = {
      steps: photo.steps,
      groups: shownGroups(photo.groups, group),
    };
    const steps = photo.steps.filter((each) => each.groupId === group.id);
    if (bare) {
      return steps
        .filter((each) => each.toolId !== BOARD_TOOL)
        .map((each) => loose(jobOf(shown, each, seen)));
    }
    return steps.map((each) =>
      jobOf(
        shown,
        each.toolId === BOARD_TOOL ? { ...each, enabled: true } : each,
        seen,
      ),
    );
  }
  if (!step) return [];
  const job = jobOf(photo, bare ? unmixed(step) : step, seen);
  return [{ ...loose(job), enabled: true }];
}

/** The photo's steps as the render worker runs them, in order. */
export const jobsOf = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) =>
  photo.steps.map((step) => jobOf(photo, step));

/**
 * Whether the photo draws vector artwork that a vector file (SVG) keeps as
 * vectors, so saving one is worth offering: a layer with an outline of its
 * own (its spec's `outline`: a shape, a path). A color fill also stays a
 * vector but alone is a tint, and text only when its font loads; neither
 * makes a photo worth a vector file.
 */
export const drawsVectors = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) =>
  jobsOf(photo).some(
    (job) =>
      job.enabled &&
      job.layers.some((layer) => !!getLayerSpec(layer.kind)?.outline),
  );

/**
 * Whether a job runs a model or other large code (a subject mask, a
 * cutout): one of its layers, or a layer it is clipped by, which draws
 * though hidden. A hidden job runs nothing.
 */
export const isHeavyJob = (job: StepJob): boolean =>
  job.enabled &&
  (hasHeavyLayer(job.layers) ||
    Object.values(job.clips ?? {}).some((jobs) => jobs.some(isHeavyJob)));

/**
 * Whether steps run a model, which previews (Samples, the looks' thumbnails)
 * never start unasked: a photo's steps, as the worker runs them,
 * or a recipe's (steps without ids, each shown, its tool's defaults
 * filling what it leaves out).
 */
export function stepsAreHeavy(
  steps: readonly (Step | PresetStep)[],
  groups: PhotoDocument['groups'] = {},
): boolean {
  const full = steps.map(
    (step, index): Step =>
      'id' in step
        ? step
        : {
            id: `step-${index}`,
            toolId: step.toolId,
            values: step.values ?? {},
            enabled: true,
          },
  );
  return jobsOf({ steps: full, groups }).some(isHeavyJob);
}
