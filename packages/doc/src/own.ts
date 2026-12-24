import type { PhotoDocument, Step } from './document';
import { runsModel } from './jobs';
import { stepZone } from './read';

/*
 * The photo's own settings: what its develop panel, Auto, the white balance
 * dropper and matching exposures work with, by one rule. They are the steps
 * under its first layer, in no group; of each kind the photo's is the first
 * without a mask (one with a mask is a local adjustment). How it mixes
 * doesn't matter. Only here is decided which step that is, and where a new
 * one goes.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/**
 * The order the photo's own settings are drawn in, over Camera RAW and the
 * canvas steps, whatever was moved first: the same values are the same
 * picture. Not the order a panel shows them in.
 */
const OWN_ORDER: readonly string[] = [
  'layer:adjust',
  'layer:tone',
  'layer:presence',
  'layer:calibration',
  'layer:levels',
  'layer:curve',
  'layer:vignette',
];

/** Whether a tool is one of the photo's own settings, which have an order. */
export const isOwnTool = (toolId: string) => OWN_ORDER.includes(toolId);

/** A step's mask, when it has one. */
export const maskOf = (step: Step): string | null => {
  const mask = step.values.mask;
  return typeof mask === 'string' && mask !== 'none' ? mask : null;
};

/**
 * Where the photo's own steps end: at its first layer (board), else at its
 * export's. Read from the bottom up to there, so what is over it, however
 * much, costs nothing.
 */
export function ownEnd({ steps, groups }: Steps): number {
  const end = steps.findIndex(
    (step) =>
      (step.groupId && groups[step.groupId]?.board) ||
      stepZone(step) === 'export',
  );
  return end < 0 ? steps.length : end;
}

/** The photo's own steps, those with a mask and further ones of a kind with them. */
export const ownSteps = (photo: Steps): Step[] =>
  photo.steps.slice(0, ownEnd(photo)).filter((step) => !step.groupId);

/** The photo's own step of a tool: the values people set for the photo as a whole. */
export const ownStep = (photo: Steps, toolId: string): Step | undefined =>
  ownSteps(photo).find((step) => step.toolId === toolId && !maskOf(step));

/** The photo's own step of every tool it has one of, read once: for a screen with many of their values. */
export function ownStepsByTool(photo: Steps): Map<string, Step> {
  const found = new Map<string, Step>();
  for (const step of ownSteps(photo)) {
    if (!found.has(step.toolId) && !maskOf(step)) found.set(step.toolId, step);
  }
  return found;
}

/**
 * Where a new step of the photo's own goes: before the lowest of those
 * drawn after its kind, else last of the photo's own. What is under a step
 * that runs a model isn't looked at, so it goes over that one: moving it
 * never runs the model again.
 */
export function ownIndex(photo: Steps, toolId: string): number {
  const end = ownEnd(photo);
  const rank = OWN_ORDER.indexOf(toolId);
  if (rank < 0) return end;
  let from = end;
  while (from > 0 && !runsModel(photo, photo.steps[from - 1])) from--;
  const later = OWN_ORDER.slice(rank + 1).map((id) => ownStep(photo, id));
  const at = photo.steps.findIndex(
    (step, index) => index >= from && later.includes(step),
  );
  return at < 0 ? end : at;
}

/** One of the photo's own steps nothing may move: it is hidden, or locked. */
export type HeldOwn = {
  toolId: string;
  stepId: string;
  by: 'hidden' | 'locked';
};

/**
 * Of the photo's own steps of `toolIds`, those hidden or locked: a value
 * moved there would change nothing, or what was to stay.
 */
export const heldOwn = (photo: Steps, toolIds: readonly string[]): HeldOwn[] =>
  toolIds.flatMap((toolId) => {
    const step = ownStep(photo, toolId);
    const by =
      step && !step.enabled ? 'hidden' : step?.locked ? 'locked' : null;
    return step && by ? [{ toolId, stepId: step.id, by }] : [];
  });

/**
 * The photo's own settings only: its develop settings, without what is on
 * layers, what is laid over them and its export (a PDF or tiles are no
 * picture to measure).
 */
export const ownSettings = (photo: Steps): Steps => ({
  steps: ownSteps(photo),
  groups: {},
});
