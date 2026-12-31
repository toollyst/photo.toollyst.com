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

/** Stand-ins for the pictures since the answers were forgotten (null: never). */
let since: WeakMap<object, object> | null = null;

/**
 * For a bench: every answer kept so far is forgotten, so the models look
 * again at a picture they saw, as at one never seen.
 */
export function forgetModelAnswers() {
  since = new WeakMap();
}

/** What a model's answer about `input` is kept by: the picture it shows. */
export function answerKey(input: object): object {
  const picture = shows.get(input) ?? input;
  if (!since) return picture;
  const key = since.get(picture) ?? {};
  since.set(picture, key);
  return key;
}
