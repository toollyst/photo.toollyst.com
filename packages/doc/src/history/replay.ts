import { stableStringify } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';

/*
 * A drag on the photo is worked out from the layers as they were when it
 * began, while an agent may change the photo meanwhile. What the drag
 * changed is told apart from the rest here, a value at a time, so it goes
 * onto the photo as it is now, and comes off it, without the agent's.
 */

/** The layers and groups of a document. */
type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

const same = (a: unknown, b: unknown) =>
  Object.is(a, b) || stableStringify(a) === stableStringify(b);

/** `onto` with the fields that differ between `from` and `to` as in `to`. */
function fields<T extends object>(from: T, to: T, onto: T): T {
  if (from === to) return onto;
  let next: Record<string, unknown> | null = null;
  const was = from as Record<string, unknown>;
  const is = to as Record<string, unknown>;
  for (const key of new Set([...Object.keys(was), ...Object.keys(is)])) {
    if (same(was[key], is[key])) continue;
    next ??= { ...(onto as Record<string, unknown>) };
    if (key in is) next[key] = is[key];
    else delete next[key];
  }
  return (next as T | null) ?? onto;
}

const NONE = {};

function step(from: Step, to: Step, onto: Step): Step {
  if (from === to) return onto;
  const { values: fromValues, overrides: fromOver, ...was } = from;
  const { values: toValues, overrides: toOver, ...is } = to;
  const { values, overrides, ...rest } = onto;
  const nextValues = fields(fromValues, toValues, values);
  const nextOver = fields(fromOver ?? NONE, toOver ?? NONE, overrides ?? NONE);
  const nextRest = fields<object>(was, is, rest) as typeof rest;
  if (
    nextValues === values &&
    nextOver === (overrides ?? NONE) &&
    nextRest === rest
  ) {
    return onto;
  }
  return {
    ...nextRest,
    values: nextValues,
    ...(Object.keys(nextOver).length || overrides
      ? { overrides: nextOver }
      : {}),
  };
}

/**
 * What changed between `from` and `to`, value by value, made on `onto`:
 * everything else there stays as it is. A layer `onto` no longer has is
 * passed over, and so are layers added or removed between the two.
 * `replayChange(after, before, now)` takes a change back.
 */
export function replayChange(from: Layers, to: Layers, onto: Layers): Layers {
  const was = new Map(from.steps.map((each) => [each.id, each]));
  const is = new Map(to.steps.map((each) => [each.id, each]));
  const steps = onto.steps.map((each) => {
    const [a, b] = [was.get(each.id), is.get(each.id)];
    return a && b ? step(a, b, each) : each;
  });
  const groups = Object.fromEntries(
    Object.entries(onto.groups).map(([id, group]) => {
      const [a, b] = [from.groups[id], to.groups[id]];
      return [id, a && b ? fields(a, b, group) : group];
    }),
  );
  return { steps, groups };
}
