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

/**
 * An item's model's answers by the picture, and by what was asked of it:
 * each worked out the first time, not kept when that fails, and all gone
 * once the model is another (removed, or updated).
 */
export function rememberedOf<T>(item: string) {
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
      }
      return pending;
    },
  };
}
