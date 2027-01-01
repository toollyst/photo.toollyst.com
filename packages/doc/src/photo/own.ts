import type { PhotoDocument, Step } from '../document';
import { runsModel } from '../jobs';
import {
  GRAY_TOOL,
  hasMany,
  MIXER_TOOL,
  maskOf,
  ownEnd,
  ownStep,
  ownSteps,
  ownStepsOf,
  POINT_COLOR_TOOL,
} from './own-steps';
import {
  DEBLUR_TOOL,
  DENOISE_TOOL,
  goesOnPhotoSide,
  photoSideIndex,
} from './photo-side';

export {
  GRAY_TOOL,
  grayStep,
  isGrayedOut,
  MIXER_TOOL,
  maskOf,
  ownEnd,
  ownStep,
  ownSteps,
  ownStepsByTool,
  ownStepsOf,
  POINT_COLOR_TOOL,
} from './own-steps';
export { DEBLUR_TOOL, DENOISE_TOOL } from './photo-side';

/*
 * The photo's own settings: what its develop panel, Auto, the white balance
 * dropper and matching exposures work with, by one rule. They are the steps
 * under its first layer, in no group; of each kind the photo's is the first
 * without a mask (one with a mask is a local adjustment). How it mixes
 * doesn't matter. Only here is decided which step that is, and where a new
 * one goes.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

export const GRADING_TOOL = 'layer:color-grading';
export const LUT_TOOL = 'layer:lut';
export const NOISE_TOOL = 'layer:noise-reduction';
export const SHARPEN_TOOL = 'layer:sharpen';
export const GRAIN_TOOL = 'layer:grain';

/**
 * The order the photo's own settings are drawn in, over Camera RAW and the
 * canvas steps, whatever was moved first: the same values are the same
 * picture. Not the order a panel shows them in.
 */
const OWN_ORDER: readonly string[] = [
  // Under all of them, on the photo's side (`photo-side.ts`), so that none
  // of them has its model run again.
  DENOISE_TOOL,
  DEBLUR_TOOL,
  // Then what takes noise out and sharpens, on the picture as it was
  // taken: over a strong curve its halos would be stronger too.
  NOISE_TOOL,
  SHARPEN_TOOL,
  'layer:adjust',
  'layer:tone',
  'layer:presence',
  'layer:calibration',
  // Gray first: the mixer then has no color to move, and the grading still tints.
  GRAY_TOOL,
  MIXER_TOOL,
  POINT_COLOR_TOOL,
  'layer:levels',
  'layer:curve',
  GRADING_TOOL,
  // Made for a photo already developed; the vignette over it keeps its color.
  LUT_TOOL,
  'layer:vignette',
  // On the picture as it will be seen: evenly, the dark corners too.
  GRAIN_TOOL,
];

/** What the photo's own color is made of, over its white balance. */
const COLOR_TOOLS: readonly string[] = [
  GRAY_TOOL,
  MIXER_TOOL,
  POINT_COLOR_TOOL,
  GRADING_TOOL,
  LUT_TOOL,
];

/**
 * Kinds turned on and off by a button of their own (Black & white, the eye
 * of a picked color, AI noise reduction, shake reduction): one that is off is as it is meant
 * to be, not held.
 */
const SWITCHED: ReadonlySet<string> = new Set([
  GRAY_TOOL,
  POINT_COLOR_TOOL,
  DENOISE_TOOL,
  DEBLUR_TOOL,
]);

/**
 * What changes only the finest detail: the light and color of the photo as
 * a whole are the same without it, and its model needn't run to tell.
 */
const FINE_TOOLS: ReadonlySet<string> = new Set([
  DENOISE_TOOL,
  DEBLUR_TOOL,
  SHARPEN_TOOL,
  GRAIN_TOOL,
]);

/** Whether a kind is turned on and off by a button of its own. */
export const isSwitched = (toolId: string) => SWITCHED.has(toolId);

/** Whether a tool is one of the photo's own settings, which have an order. */
export const isOwnTool = (toolId: string) => OWN_ORDER.includes(toolId);

/**
 * Where a new step of the photo's own goes: before the lowest of those
 * drawn after its kind, else last of the photo's own. What is under a step
 * that runs a model isn't looked at, so it goes over that one: moving it
 * never runs the model again. What the photo has on its side (AI noise
 * reduction, its lens) goes under those too, and under the canvas steps: a
 * cutout over it runs once more, where the noise model over the exposure
 * would run at each move of it.
 */
export function ownIndex(photo: Steps, toolId: string): number {
  const end = ownEnd(photo);
  if (goesOnPhotoSide(photo, toolId)) return photoSideIndex(photo, toolId);
  const rank = OWN_ORDER.indexOf(toolId);
  if (rank < 0) return end;
  let from = end;
  while (from > 0 && !runsModel(photo, photo.steps[from - 1])) from--;
  const later = new Set(
    OWN_ORDER.slice(rank + 1).flatMap((id) => ownStepsOf(photo, id)),
  );
  const at = photo.steps.findIndex(
    (step, index) => index >= from && later.has(step),
  );
  return at < 0 ? end : at;
}

/**
 * Where a new step goes when it is one of the photo's own settings, the
 * first of its kind and without a mask (a picked color: any): its place
 * among them. Null for any other, which is laid over what there is.
 */
export function ownPlace(
  photo: Steps,
  toolId: string,
  values: Step['values'] = {},
): number | null {
  if (goesOnPhotoSide(photo, toolId, values)) {
    return photoSideIndex(photo, toolId);
  }
  const own =
    isOwnTool(toolId) &&
    !maskOf({ values }) &&
    (hasMany(toolId) || !ownStep(photo, toolId));
  return own ? ownIndex(photo, toolId) : null;
}

/** One of the photo's own steps nothing may move: it is hidden, or locked. */
export type HeldOwn = {
  toolId: string;
  stepId: string;
  by: 'hidden' | 'locked';
};

/**
 * Of the photo's own steps of `toolIds`, those hidden or locked: a value
 * moved there would change nothing, or what was to stay. One that has a
 * button to be off by is held by its lock alone.
 */
export const heldOwn = (photo: Steps, toolIds: readonly string[]): HeldOwn[] =>
  toolIds.flatMap((toolId) =>
    ownStepsOf(photo, toolId).flatMap((step): HeldOwn[] => {
      const by =
        !step.enabled && !isSwitched(toolId)
          ? 'hidden'
          : step.locked
            ? 'locked'
            : null;
      return by ? [{ toolId, stepId: step.id, by }] : [];
    }),
  );

/**
 * The photo's own settings only: its develop settings, without what is on
 * layers, what is laid over them and its export (a PDF or tiles are no
 * picture to measure).
 */
export const ownSettings = (photo: Steps): Steps => ({
  steps: ownSteps(photo),
  groups: {},
});

/**
 * What of them the photo's light and color are measured on: not what only
 * changes its finest detail, whose model would run for it unseen, nor what
 * is on part of it alone (a sky darkened).
 */
export const measuredSettings = (photo: Steps): Steps => ({
  steps: ownSteps(photo).filter(
    (step) => !FINE_TOOLS.has(step.toolId) && !maskOf(step),
  ),
  groups: {},
});

/** The same without the photo's own color steps: what is under them, for measuring its light and its cast. */
export const withoutOwnColor = (photo: Steps): Steps => {
  const color = new Set(COLOR_TOOLS.flatMap((id) => ownStepsOf(photo, id)));
  return { ...photo, steps: photo.steps.filter((step) => !color.has(step)) };
};
