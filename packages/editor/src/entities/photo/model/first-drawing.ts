import type { Step } from './types';

/*
 * The steps drawn in this window and those an edit put in there, by photo:
 * which is being drawn for the first time since it was asked for, with
 * nothing of it to see yet. Results alone don't tell: they go as a step is
 * undone or removed, and a photo opened with its steps (a work, a project
 * file, a copy) has none of them.
 */

/** By photo and step: whether its picture has come in. */
const seen = new Map<string, Map<string, boolean>>();

const seenOf = (photoId: string) => {
  const steps = seen.get(photoId) ?? new Map<string, boolean>();
  seen.set(photoId, steps);
  return steps;
};

/** An edit left the photo with `after`: what it put in is yet to be drawn. */
export function noteAdded(photoId: string, before: Step[], after: Step[]) {
  const had = new Set(before.map(({ id }) => id));
  const steps = seenOf(photoId);
  for (const { id } of after) {
    if (!had.has(id) && !steps.has(id)) steps.set(id, false);
  }
}

/** Steps' own pictures are in, at the photo's full size. */
export function noteDrawn(photoId: string, stepIds: Iterable<string>) {
  const steps = seenOf(photoId);
  for (const id of stepIds) steps.set(id, true);
}

/** The photo closed. */
export function forgetDrawn(photoId: string) {
  seen.delete(photoId);
}

/** Whether an edit made in this window put the step in and it was never drawn since. */
export const drawnFirst = (photoId: string, stepId: string): boolean =>
  seen.get(photoId)?.get(stepId) === false;
