import { whenForgotten } from './onnx';

/*
 * Worker only. What the device's models say about a picture is kept by
 * the picture (`cachedSubjectMask`, `cachedSkyMask`, `cachedDepth`, …),
 * so a model looks once whichever layer, mask or area asks. A bitmap made
 * for one look only (a GPU picture read in 8 bits, `gpu/model-input.ts`)
 * is let go right after: it is tagged with what it shows, and the answer
 * is kept by that, never by the bitmap (RT-155). What a photo's step is
 * drawn with is kept with the photo too, by what it is of
 * (`answering.ts`).
 */

const shows = new WeakMap<object, object>();

/** Tells that `view` holds `picture`'s pixels, for one look. */
export function viewOf(view: object, picture: object) {
  shows.set(view, picture);
}

/** What a model's answer about `input` is kept by: the picture it shows. */
export const answerKey = (input: object): object => shows.get(input) ?? input;

/** What selections looked at last, by what it is made of (`madeOf`): the first drawing of each. */
const looked = new Map<string, object>();
/** Few: each may hold what several models said. */
const LOOKED = 4;

/**
 * Tells that `picture` is what a selection looks at, made of `name` (the
 * steps it is after). Drawn again for another look, once steps that aren't
 * in it came under it and the photo's own drawing of it is gone, it is
 * asked about as the first drawing was: a model looks once.
 */
export function madeOf(name: string, picture: object) {
  const first = looked.get(name) ?? answerKey(picture);
  looked.delete(name);
  looked.set(name, first);
  if (first !== answerKey(picture)) viewOf(picture, first);
  for (const old of looked.keys()) {
    if (looked.size <= LOOKED) break;
    looked.delete(old);
  }
}

/**
 * An item's model's answers by the picture, and by what was asked of it:
 * each worked out the first time, not kept when that fails, and all gone
 * once the model is another (removed, or updated). Of a picture, the
 * `most` asked for last, where each is large.
 */
export function rememberedOf<T>(item: string, most = Number.POSITIVE_INFINITY) {
  let known = new WeakMap<object, Map<string, Promise<T>>>();
  whenForgotten(item, () => {
    known = new WeakMap();
  });
  return {
    get: (input: object, ask = '') => known.get(answerKey(input))?.get(ask),
    of(input: object, ask: string, work: () => Promise<T>): Promise<T> {
      const picture = answerKey(input);
      const all = known.get(picture) ?? new Map<string, Promise<T>>();
      known.set(picture, all);
      let pending = all.get(ask);
      if (!pending) {
        pending = work();
        all.set(ask, pending);
        pending.catch(() => all.delete(ask));
      } else {
        // Asked for again: the last one now.
        all.delete(ask);
        all.set(ask, pending);
      }
      for (const old of all.keys()) {
        if (all.size <= most) break;
        all.delete(old);
      }
      return pending;
    },
  };
}
