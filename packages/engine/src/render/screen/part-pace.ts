import { stableStringify } from '../../core/hash';
import { KEPT_MS } from '../briefly';
import type { StepJob } from '../protocol';

/*
 * How much of what a dense screen shows at 100 % a value is drawn on while
 * it is dragged (`part.ts`): the middle, or all of it where that is as good
 * as at once. How long that takes is known by the value itself: a layer
 * keeps what it worked out for all but one of its values, so the amount of
 * a sharpening takes a tenth of its radius. Pure.
 */

/** All of it is drawn when it takes no longer than this, in ms: with what the window does to show it, about a tenth of a second. */
export const AT_ONCE_MS = 50;

export type Pace = {
  /** The steps drawn last, for what was where on the screen, and when. */
  steps: readonly StepJob[];
  place: string;
  at: number;
  /** The one value that changes from picture to picture (`changedValue`); null when it isn't known. */
  value: string | null;
  /** How long a pixel took, in ms, of the last two drawn for a new value of it. */
  took: readonly number[];
  /** All that is seen is drawn: from then on for as long as it is that value. */
  whole: boolean;
  /** It is about to be drawn for a new value of it, not for the same again. */
  counts: boolean;
};

const textOf = (value: unknown) => stableStringify(value);

/**
 * The only value two lists of steps differ by, by a name of its own: ''
 * when they are the same, null when more than one does, or anything else.
 */
export function changedValue(
  before: readonly StepJob[],
  now: readonly StepJob[],
): string | null {
  if (before === now) return '';
  if (before.length !== now.length) return null;
  let found = '';
  for (const [i, step] of now.entries()) {
    const last = before[i];
    if (last === step || textOf(last) === textOf(step)) continue;
    const { layers, ...rest } = step;
    const { layers: were, ...rested } = last;
    if (layers.length !== were.length || textOf(rest) !== textOf(rested)) {
      return null;
    }
    for (const [k, { props, ...layer }] of layers.entries()) {
      const { props: old, ...own } = were[k];
      if (textOf(layer) !== textOf(own)) return null;
      for (const name of new Set([
        ...Object.keys(old),
        ...Object.keys(props),
      ])) {
        if (textOf(old[name]) === textOf(props[name])) continue;
        if (found) return null;
        found = `${step.id} ${k} ${name}`;
      }
    }
  }
  return found;
}

/** What is known of how fast it goes, as `steps` are about to be drawn. */
export function paceBefore(
  last: Pace | null,
  { steps, place, at }: Pick<Pace, 'steps' | 'place' | 'at'>,
): Pace {
  const now = { steps, place, at };
  const forgotten = !last || last.place !== place || at - last.at > KEPT_MS;
  const value = forgotten ? null : changedValue(last.steps, steps);
  // The same again: nothing new is known of it.
  if (last && value === '') return { ...last, ...now, counts: false };
  if (last && value !== null && value === last.value) {
    return { ...last, ...now, counts: true };
  }
  return { ...now, value, took: [], whole: false, counts: value !== null };
}

/** What is known once `pixels` of them were drawn in `ms`, `all` being how many are seen. */
export function paceAfter(
  pace: Pace,
  {
    ms,
    pixels,
    all,
    at,
  }: { ms: number; pixels: number; all: number; at: number },
): Pace {
  if (!pace.counts) return { ...pace, at };
  const took = [...pace.took, ms / pixels].slice(-2);
  const quick =
    took.length === 2 && took.every((each) => each * all <= AT_ONCE_MS);
  return { ...pace, at, took, whole: pace.whole || quick };
}
