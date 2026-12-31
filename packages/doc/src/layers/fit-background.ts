import { type AreaJob, getLayerSpec, layerKindOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { areaJob } from '../area/area';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { skyOf } from '../photo/sky-in';
import {
  BOARD_TOOL,
  boardOf,
  groupChain,
  groupSteps,
  inGroup,
  isStepLocked,
} from '../read';

/*
 * A picture put on another made to belong there: five layers over what is
 * on its layer, each reading what is under it, in the order that makes
 * them work (the colors first; blurred before it is grained, or the grain
 * would be blurred away; the light on its edge; and the shadow under it all
 * last). One of each at the most is a layer's own, whoever put it there.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

export type FitKind =
  | 'harmonize'
  | 'match-focus'
  | 'match-grain'
  | 'light-wrap'
  | 'cast-shadow';

/** In order, and what each starts at when it is put on. */
const STARTS: Record<FitKind, Record<string, unknown>> = {
  harmonize: { strength: 60, how: 'light' },
  'match-focus': { amount: 100 },
  'match-grain': { amount: 100 },
  'light-wrap': { amount: 40 },
  'cast-shadow': { darkness: 50 },
};

export const FIT_KINDS = Object.keys(STARTS) as FitKind[];

/**
 * Those one press puts on. The rest are for a hand to say: a person stands
 * sharp before what is out of focus, and only they know where a shadow falls.
 */
const AT_ONCE: readonly FitKind[] = ['harmonize', 'match-grain', 'light-wrap'];

const toolOf = (kind: FitKind) => `layer:${kind}`;
const kindOf = (step: Step) => {
  const kind = layerKindOf(step.toolId) as FitKind | null;
  return kind && kind in STARTS ? kind : null;
};

/**
 * The layer that would be fitted for a step or a layer (its id): one with a
 * picture on it, over something. Null for anything else.
 */
export function fitLayerOf(photo: Steps, id: string): string | null {
  const step = photo.steps.find((each) => each.id === id);
  const board = step ? boardOf(photo, step)?.id : photo.groups[id]?.board && id;
  if (!board || photo.groups[board]?.passThrough) return null;
  // A sky has its own way to belong.
  if (skyOf(photo, board)) return null;
  return photo.steps.some(
    (each) =>
      each.groupId === board &&
      !!getLayerSpec(layerKindOf(each.toolId) ?? '')?.picture,
  )
    ? board
    : null;
}

/** Each of the five a layer has. */
export const fitsOf = (
  photo: Steps,
  layerId: string,
): Partial<Record<FitKind, Step>> =>
  Object.fromEntries(
    photo.steps.flatMap((step) => {
      const kind = step.groupId === layerId ? kindOf(step) : null;
      return kind ? [[kind, step]] : [];
    }),
  );

/** The photo without what fits a layer to its background: what is drawn on it, and where. */
const unfitted = (photo: PhotoDocument, layerId: string): PhotoDocument => {
  const fits = new Set(Object.values(fitsOf(photo, layerId)));
  return { ...photo, steps: photo.steps.filter((step) => !fits.has(step)) };
};

/** The steps that say what is drawn on a layer, and where. */
export const drawnOn = (photo: PhotoDocument, layerId: string): Step[] =>
  groupSteps(unfitted(photo, layerId), layerId);

/** All that is drawn on a layer, as an area, for the box round it (`areaBounds`): not the shadow it is given. */
export const drawnJob = (
  photo: PhotoDocument,
  layerId: string,
): AreaJob | null =>
  areaJob(unfitted(photo, layerId), {
    parts: [{ op: 'add', shape: { kind: 'layer', id: layerId } }],
    feather: 0,
    invert: false,
  });

const isLayerHeld = (photo: Steps, layerId: string) =>
  photo.steps.some(
    (step) =>
      step.groupId === layerId &&
      step.toolId === BOARD_TOOL &&
      isStepLocked(photo, step),
  );

/** Steps with one of the five put on, in its place among them, over the rest of the layer. */
function withFit(
  { steps, groups }: Steps,
  layerId: string,
  kind: FitKind,
): Step[] {
  const tool = getTool(toolOf(kind));
  if (!tool) return steps;
  const rank = FIT_KINDS.indexOf(kind);
  let at = -1;
  steps.forEach((step, i) => {
    if (!inGroup({ groups }, step, layerId)) return;
    const own = step.groupId === layerId ? kindOf(step) : null;
    if (!own || FIT_KINDS.indexOf(own) < rank) at = i;
  });
  return at < 0
    ? steps
    : [
        ...steps.slice(0, at + 1),
        toolStep(tool, { ...STARTS[kind] }, [], layerId),
        ...steps.slice(at + 1),
      ];
}

const shown = (steps: Step[], id: string, enabled: boolean) =>
  steps.map((step) => (step.id === id ? { ...step, enabled } : step));

/** Turns one of the five on, as it was or as it starts, or off, as it is. Null when it is so already, or the layer is locked. */
export function setFit(
  photo: PhotoDocument,
  layerId: string,
  kind: FitKind,
  on: boolean,
): Edit | null {
  if (!photo.groups[layerId] || isLayerHeld(photo, layerId)) return null;
  const step = fitsOf(photo, layerId)[kind];
  if (on === !!step?.enabled) return null;
  return {
    label: on ? 'Fit to the background' : 'Not fitted',
    steps: step
      ? shown(photo.steps, step.id, on)
      : withFit(photo, layerId, kind),
    selection: photo.selection,
    result: undefined,
  };
}

/**
 * Fits a layer to what is under it: its colors and light, its grain, and
 * the light round its edge, those it has not yet. Null when it has them
 * all, or is locked.
 */
export function fitToBackground(
  photo: PhotoDocument,
  layerId: string,
): Edit | null {
  let steps: Step[] | null = null;
  let now = photo;
  for (const kind of AT_ONCE) {
    const edit = setFit(now, layerId, kind, true);
    if (!edit) continue;
    steps = edit.steps;
    now = { ...now, steps };
  }
  return (
    steps && {
      label: 'Fit to the background',
      steps,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** Whether a layer has all that one press puts on. */
export const isFitted = (photo: Steps, layerId: string): boolean => {
  const fits = fitsOf(photo, layerId);
  return AT_ONCE.every((kind) => fits[kind]?.enabled);
};

/** The layer that what is selected is on, to be fitted. */
export function layerToFit(photo: PhotoDocument): string | null {
  const { selection } = photo;
  const id =
    selection.kind === 'step'
      ? selection.stepId
      : selection.kind === 'group'
        ? selection.groupId
        : null;
  if (!id) return null;
  const own = fitLayerOf(photo, id);
  if (own) return own;
  // One of the five itself, or what else is on it.
  const step = photo.steps.find((each) => each.id === id);
  return (
    groupChain(photo.groups, step?.groupId).find((group) =>
      fitLayerOf(photo, group),
    ) ?? null
  );
}
