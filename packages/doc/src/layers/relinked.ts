import type { Step } from '../document';

/*
 * Copies of steps made together: a mask that names one of them (what it is
 * clipped by, a layer's shape, a layer it looks at) or a color matched to one
 * names its copy, as the
 * original named the original.
 */

/** A value with every id in it that `ids` has as the other. */
export function mapped<T>(value: T, ids: ReadonlyMap<string, string>): T {
  if (typeof value === 'string') return (ids.get(value) ?? value) as T;
  if (Array.isArray(value)) {
    // Points of a stroke, by the thousand: no names.
    return typeof value[0] === 'number'
      ? value
      : (value.map((each) => mapped(each, ids)) as T);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, mapped(each, ids)]),
    ) as T;
  }
  return value;
}

/** What of a step's values a mask names layers in, or what it is matched to and measured within. */
const NAMING = ['maskLayer', 'maskSelection', 'keep', 'layer', 'within'];

/** A copied step whose mask names the copies `ids` gives, by the ids they were copied from. */
export function relinked(step: Step, ids: ReadonlyMap<string, string>): Step {
  const named = NAMING.filter((key) => step.values[key]);
  if (!named.length) return step;
  return {
    ...step,
    values: {
      ...step.values,
      ...Object.fromEntries(
        named.map((key) => [key, mapped(step.values[key], ids)]),
      ),
    },
  };
}
