import type { StepJob } from '../protocol';

/*
 * A photo's steps as they go to the render worker for a run. A document of
 * a thousand layers is written out and read again by the browser each time
 * it is sent, on the window's own thread; while a hand drags one of them,
 * the others are said by where they were in the run before.
 */

/** A step, or its place among the steps sent before. */
export type SentStep = StepJob | number;

/** `steps` for one who has `before`: those that are the very same are said by their place. */
export function shortened(
  steps: readonly StepJob[],
  before: readonly StepJob[] | undefined,
): SentStep[] {
  if (!before?.length) return [...steps];
  // Most are where they were: the rest are looked up only when one isn't.
  let places: Map<StepJob, number> | undefined;
  return steps.map((step, i) => {
    if (before[i] === step) return i;
    places ??= new Map(before.map((each, at) => [each, at]));
    return places.get(step) ?? step;
  });
}

/** The steps as they were before they were `shortened`. */
export const inFull = (
  steps: readonly SentStep[],
  before: readonly StepJob[] = [],
): StepJob[] =>
  steps.map((step) => (typeof step === 'number' ? before[step] : step));
