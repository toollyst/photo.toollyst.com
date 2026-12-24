import {
  type FormValues,
  getLayerSpec,
  hasHeavyLayer,
  type InstanceOverride,
  isHeavyLayer,
  type LayerData,
  layerKindOf,
  layerReads,
  photoRefs,
  type StepJob,
} from '@photo/engine';

import type { PhotoDocument, Step, StepGroup } from './document';
import { sameSteps } from './edit';
import {
  BOARD_TOOL,
  boardPath,
  groupChain,
  groupSteps,
  isStepOn,
  parentOf,
} from './read';
import { stepLayers } from './step-layers';
import { overriddenSteps } from './symbol-overrides';
import { withWraps } from './text-wrap';

/** Other photos these steps read, e.g. the photos in a collage. */
export function stepRefs(steps: Step[]): string[] {
  return steps.flatMap((step) => {
    const layers = step.enabled ? stepLayers(step) : null;
    return layers ? photoRefs(layers) : [];
  });
}

/** A PDF output's layers with the document's resolution, which sizes a page the same as the photo. */
const withResolution = (
  photo: Partial<Pick<PhotoDocument, 'layout'>>,
  layers: LayerData[],
): LayerData[] =>
  layers.map((layer) =>
    layer.kind === 'pdf'
      ? { ...layer, props: { ...layer.props, ppi: photo.layout?.ppi ?? 0 } }
      : layer,
  );

/**
 * Whether two documents draw the same: their steps and groups, and what
 * of the rest the jobs take (the resolution).
 */
export const samePicture = (
  a: Pick<PhotoDocument, 'steps' | 'groups'> &
    Partial<Pick<PhotoDocument, 'layout'>>,
  b: Pick<PhotoDocument, 'steps' | 'groups'> &
    Partial<Pick<PhotoDocument, 'layout'>>,
) => sameSteps(a, b) && (a.layout?.ppi ?? 0) === (b.layout?.ppi ?? 0);

/**
 * Whether two documents draw the same up to a step, whatever is over it: a
 * picture made of one is the other's too. What a layer reads of those over
 * it (a clip) isn't looked at.
 */
export function samePictureUpTo(
  a: Pick<PhotoDocument, 'steps' | 'groups'>,
  b: Pick<PhotoDocument, 'steps' | 'groups'>,
  stepId: string,
): boolean {
  const last = a.steps.findIndex((step) => step.id === stepId);
  if (last < 0) return false;
  if (a.steps === b.steps && a.groups === b.groups) return true;
  for (let i = 0; i <= last; i++) {
    const step = a.steps[i];
    if (step !== b.steps[i]) return false;
    const chain = groupChain(a.groups, step.groupId);
    if (chain.some((id) => a.groups[id] !== b.groups[id])) return false;
  }
  return true;
}

/**
 * Whether a layer's board starts as what is under it: an adjustment layer,
 * or one that passes through.
 */
export const fromBelow = (group: StepGroup | undefined) =>
  !!group && (group.adjusts === true || group.passThrough === true);

/**
 * A step as the render worker sees it. `enabled` is false when it or its
 * group (or a layer that group is in) is bypassed. With the photo's
 * `steps`, a clipping mask carries what it clips by, an instance the
 * layer it draws again, and a brush its artwork (`aloneJobs`); `seen` are the ids already being
 * resolved, so clips that name each other end. `below` draws it as part of
 * that layer alone: only the layers inside that one count.
 */
export function jobOf(
  photo: Pick<PhotoDocument, 'groups'> &
    Partial<Pick<PhotoDocument, 'steps' | 'layout'>>,
  step: Step,
  seen: ReadonlySet<string> = new Set(),
  below?: string,
): StepJob {
  const drawn = stepLayers(step);
  if (!drawn) return { id: step.id, enabled: false, layers: [] };
  const made = withResolution(photo, drawn);
  // What its text wraps around, as the layers above it are now.
  const layers = photo.steps
    ? withWraps({ steps: photo.steps, groups: photo.groups }, step, made)
    : made;
  const [board = null, ...inner] = boardPath(photo, step, below);
  const clips: Record<string, StepJob[]> = {};
  if (photo.steps) {
    const own = new Set([...seen, step.id]);
    // What it clips by, the layer an instance draws again (with what this
    // instance draws differently), a brush's artwork.
    for (const layer of layers) {
      const steps =
        layer.kind === 'instance'
          ? overriddenSteps(
              photo.steps,
              layer.props.overrides as InstanceOverride[],
            )
          : photo.steps;
      for (const by of layerReads(layer)) {
        if (own.has(by) || by in clips) continue;
        const jobs = aloneJobs({ steps, groups: photo.groups }, by, {
          seen: new Set([...own, by]),
        });
        if (jobs.length) clips[by] = jobs;
      }
    }
  }
  return {
    id: step.id,
    enabled: isStepOn(photo, step, below),
    ...(board ? { board } : {}),
    ...(board && fromBelow(photo.groups[board]) ? { boardFrom: 'below' } : {}),
    ...(inner.length
      ? {
          nested: inner.map((id) => ({
            board: id,
            ...(fromBelow(photo.groups[id])
              ? { boardFrom: 'below' as const }
              : {}),
          })),
        }
      : {}),
    layers,
    ...(Object.keys(clips).length ? { clips } : {}),
  };
}

/** A job drawn on its own, not as part of a board. */
export const loose = ({
  board: _board,
  boardFrom: _from,
  nested: _nested,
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

/** The groups with `group` shown. */
const shownGroups = (
  groups: PhotoDocument['groups'],
  group: StepGroup,
): PhotoDocument['groups'] => ({
  ...groups,
  [group.id]: { ...group, enabled: true },
});

/**
 * What one layer draws on its own: a step, or a whole layer (its group id,
 * or its own step's id), the layers inside it with it. Shown even when
 * hidden, or in a hidden layer: a layer can be only a clip. As a clip takes it, a layer draws as a board (with its own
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
    const steps = groupSteps(photo, group.id);
    const own = (each: Step) =>
      each.groupId === group.id && each.toolId === BOARD_TOOL;
    if (bare) {
      // What is on it loose; the layers inside it as layers.
      return steps
        .filter((each) => !own(each))
        .map((each) => jobOf(shown, each, seen, group.id));
    }
    const outer = parentOf(photo.groups, group.id);
    return steps.map((each) =>
      jobOf(shown, own(each) ? { ...each, enabled: true } : each, seen, outer),
    );
  }
  if (!step) return [];
  const job = jobOf(photo, bare ? unmixed(step) : step, seen);
  return [{ ...loose(job), enabled: true }];
}

/** The photo's steps as the render worker runs them, in order. */
export const jobsOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'> &
    Partial<Pick<PhotoDocument, 'layout'>>,
) => photo.steps.map((step) => jobOf(photo, step));

/** Paths a Live Paint fills and strokes: vector artwork without one outline. */
const LIVE_PAINT_KIND = 'live-paint';

/**
 * Whether the photo draws vector artwork that a vector file (SVG) keeps as
 * vectors, so saving one is worth offering: a layer with an outline of its
 * own (its spec's `outline`: a shape, a path), or a Live Paint. A color
 * fill also stays a vector but alone is a tint, and text only when its
 * font loads; neither makes a photo worth a vector file.
 */
export const drawsVectors = (photo: Pick<PhotoDocument, 'steps' | 'groups'>) =>
  jobsOf(photo).some(
    (job) =>
      job.enabled &&
      job.layers.some(
        (layer) =>
          !!getLayerSpec(layer.kind)?.outline || layer.kind === LIVE_PAINT_KIND,
      ),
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
 * Whether steps run a model, which previews never start unasked: a photo's
 * steps, as the worker runs them, or layers without ids (each shown, its
 * defaults filling what it leaves out).
 */
export function stepsAreHeavy(
  steps: readonly (Step | { toolId: string; values?: FormValues })[],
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

/** Fills the area from a model, which its spec doesn't say (`heavy`) yet. */
const fillsByModel = ({ kind, props }: LayerData) =>
  kind === 'inpaint' && props.fill === 'model';

/**
 * Whether a step keeps only part of the photo, or draws part of it anew,
 * by a model: a cutout, a fill. Where it did, the photo's own light and
 * color no longer show.
 */
export const cutOrFilled = (step: Step): boolean =>
  !!stepLayers(step)?.some(
    (layer) => layer.kind === 'cutout' || fillsByModel(layer),
  );

/**
 * Whether a layer runs a model, or other work of seconds, again each time
 * what is under it changes. Not an enlarging: over 2560 px its preview is
 * the copy scaled up, without the model.
 */
const runsAgain = (layer: LayerData) =>
  layer.kind !== 'upscale' && (isHeavyLayer(layer) || fillsByModel(layer));

const runsAgainIn = (job: StepJob): boolean =>
  job.enabled &&
  (job.layers.some(runsAgain) ||
    Object.values(job.clips ?? {}).some((jobs) => jobs.some(runsAgainIn)));

/** What a step's layers do on their own, asked at every move of a slider: found once per step (`stepLayers`). */
const known = new WeakMap<LayerData[], 'runs' | 'reads' | 'neither'>();

function doingOf(layers: LayerData[]) {
  let doing = known.get(layers);
  if (!doing) {
    doing = layers.some(runsAgain)
      ? 'runs'
      : layers.some((layer) => layerReads(layer).length > 0)
        ? 'reads'
        : 'neither';
    known.set(layers, doing);
  }
  return doing;
}

/**
 * Whether a step runs a model (or a merge, edges filled: seconds) again
 * each time what is under it changes: itself, its mask, or a layer it
 * draws. Any step of the photo, on a layer or masked too; a hidden one
 * runs nothing.
 */
export function runsModel(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
): boolean {
  const layers = stepLayers(step);
  const doing = layers ? doingOf(layers) : 'neither';
  if (doing === 'neither' || !isStepOn(photo, step)) return false;
  // Its job, with what it draws, only where it draws other layers.
  return doing === 'runs' || runsAgainIn(jobOf(photo, step));
}

/**
 * Whether an edit under way (a slider dragged) changed one of the photo's
 * own settings under a step that runs a model: each move would start the
 * model for a picture nobody waits for, so the picture waits for the hand
 * to stop. What is over the model, and the values of a step whose own mask
 * the model finds, are drawn as they move.
 */
export function waitsForModel(
  before: Pick<PhotoDocument, 'steps'>,
  after: Pick<PhotoDocument, 'steps' | 'groups'>,
): boolean {
  const at = after.steps.findIndex((step, i) => step !== before.steps[i]);
  if (at < 0 || after.steps[at].groupId) return false;
  return after.steps.slice(at + 1).some((step) => runsModel(after, step));
}
