/*
 * Worker only. What the device's models say about a picture is kept by
 * the picture (`cachedSubjectMask`, `cachedSkyMask`, `cachedDepth`, …),
 * so a model looks once whichever layer, mask or area asks. A bitmap made
 * for one look only (a GPU picture read in 8 bits, `gpu/model-input.ts`)
 * is let go right after: it is tagged with what it shows, and the answer
 * is kept by that, never by the bitmap (RT-155).
 */

const shows = new WeakMap<object, object>();

/** Tells that `view` holds `picture`'s pixels, for one look. */
export function viewOf(view: object, picture: object) {
  shows.set(view, picture);
}

/** What a model's answer about `input` is kept by: the picture it shows. */
export const answerKey = (input: object): object => shows.get(input) ?? input;
