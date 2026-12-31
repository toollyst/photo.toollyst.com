import type { PhotoDocument, Step } from '../document';
import { isStepOn, RAW_TOOL } from '../read';
import { stepZone } from '../zone';
import { ownStep } from './own-steps';
import { DENOISE_TOOL } from './photo-side';

/*
 * AI noise reduction in a document made before it went on the photo's side
 * (`photo-side.ts`): over the photo's canvas steps, so a lens or a crop put
 * in now would change what its model is given, and minutes of it would run
 * again. Where it was made on the photo itself, that is what it is given on
 * the photo's side too: it goes there with the first step that would come
 * under it, and its picture and what the model answered stay. Made on a
 * cropped photo, or over another setting, it is another picture: it stays
 * where it is, and what has its model run again says so (`noiseIsLate`).
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** Whether a step is given the photo as it was opened, or as Camera RAW developed it. */
function onPhotoItself(photo: Steps, step: Step): boolean {
  const under = photo.steps.slice(0, photo.steps.indexOf(step));
  return !under.some(
    (each) => each.toolId !== RAW_TOOL && isStepOn(photo, each),
  );
}

/** The steps an edit leaves, `before` being the photo it was made on, with the noise reduction on the photo's side when one now comes under it. */
export function noiseFirst(before: Steps, after: Steps): Step[] {
  const { steps } = after;
  const was = ownStep(before, DENOISE_TOOL);
  if (!was || was.photoSide || !onPhotoItself(before, was)) return steps;
  const now = ownStep(after, DENOISE_TOOL);
  if (now?.id !== was.id || now.photoSide) return steps;
  const on = new Set(
    before.steps.filter((step) => isStepOn(before, step)).map(({ id }) => id),
  );
  const isCanvas = (step: Step) =>
    stepZone(step) === 'canvas' && step.toolId !== RAW_TOOL;
  const comesUnder = steps.some(
    (step) => isCanvas(step) && !on.has(step.id) && isStepOn(after, step),
  );
  // Another setting put under it as well: it was to be over that.
  const layers = { ...after, steps: steps.filter((step) => !isCanvas(step)) };
  if (!comesUnder || !onPhotoItself(layers, now)) return steps;
  return steps.map((step) =>
    step === now ? { ...step, photoSide: true as const } : step,
  );
}

/**
 * Whether the photo's AI noise reduction is on over a crop, a turn or
 * another setting, as documents made before have it: a lens or a crop
 * changed under it has its model run again, until it is taken away and
 * turned on anew.
 */
export function noiseIsLate(photo: Steps): boolean {
  const step = ownStep(photo, DENOISE_TOOL);
  return !!step?.enabled && !step.photoSide && !onPhotoItself(photo, step);
}
