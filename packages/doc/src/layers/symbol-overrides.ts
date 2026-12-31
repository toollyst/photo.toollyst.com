import type { InstanceOverride } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { groupSteps } from '../read';
import { lookKeys } from './graphic-style';

/*
 * Illustrator's dynamic symbols: an instance recolors parts of what it
 * draws (a fill, a stroke, an opacity, the look), in itself alone; the
 * original stays live and whatever the instance leaves follows it. Kept as
 * the instance's `overrides`, put on the original's steps as its job is
 * made (`jobOf`), so they draw, bake and break with it.
 */

const INSTANCE_TOOL = 'layer:instance';

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The look's settings a step has: its own name for each, from either name. */
function lookNames(step: Step): Map<string, string> {
  const names = new Map<string, string>();
  for (const [own, key] of lookKeys(step)) {
    names.set(own, own);
    names.set(key, own);
  }
  return names;
}

/**
 * The steps with an instance's overrides put on them: each part's own
 * values replaced by those it sets of its look. The same steps when it
 * sets none.
 */
export function overriddenSteps(
  steps: readonly Step[],
  overrides: readonly InstanceOverride[] | undefined,
): Step[] {
  if (!overrides?.length) return steps as Step[];
  const byId = new Map(overrides.map((each) => [each.id, each.values]));
  return steps.map((step) => {
    const values = byId.get(step.id);
    if (!values) return step;
    const names = lookNames(step);
    const set = Object.entries(values).flatMap(([key, value]) => {
      const own = names.get(key);
      return own ? [[own, value] as const] : [];
    });
    return set.length
      ? { ...step, values: { ...step.values, ...Object.fromEntries(set) } }
      : step;
  });
}

/** An instance step's overrides, as kept. */
export const overridesOf = (step: Step | undefined): InstanceOverride[] =>
  Array.isArray(step?.values.overrides)
    ? (step.values.overrides as InstanceOverride[])
    : [];

/** The steps of what an instance draws: the step, or those on the layer. */
export function instanceParts(photo: PhotoDocument, stepId: string): Step[] {
  const instance = photo.steps.find((step) => step.id === stepId);
  if (instance?.toolId !== INSTANCE_TOOL) return [];
  const of = String(instance.values.of ?? '');
  return photo.groups[of]
    ? groupSteps(photo, of)
    : photo.steps.filter((step) => step.id === of);
}

/** The instance with its overrides as given, as an edit. */
function withOverrides(
  photo: PhotoDocument,
  instance: Step,
  overrides: InstanceOverride[],
  label: string,
  key?: string,
): Edit<string> {
  return {
    label,
    steps: photo.steps.map((step) =>
      step === instance
        ? { ...step, values: { ...step.values, overrides } }
        : step,
    ),
    selection: photo.selection,
    ...(key ? { key } : {}),
    result: instance.id,
  };
}

/**
 * Sets, in the instance `stepId` alone, values of the look of `part` (a
 * step of its original; left out, the original when that is one step):
 * fill, stroke, strokeWidth, opacity, blend, appearance … by its own names
 * or the look's (text's fill is its color). A null value, or the part's
 * own, follows the original again. One undo (a drag's changes as one).
 * Null when it is no instance, the part is not in its original, or nothing
 * given is a setting of that part's look.
 */
export function overrideInstance(
  photo: PhotoDocument,
  input: { stepId: string; part?: string; values: Record<string, unknown> },
): Edit<string> | null {
  const instance = photo.steps.find((step) => step.id === input.stepId);
  const parts = instanceParts(photo, input.stepId);
  if (!instance || !parts.length) return null;
  const part = input.part
    ? parts.find((step) => step.id === input.part)
    : parts.length === 1
      ? parts[0]
      : undefined;
  if (!part) return null;
  const names = lookNames(part);
  const given = Object.entries(input.values).flatMap(([key, value]) => {
    const own = names.get(key);
    return own ? [[own, value] as const] : [];
  });
  if (!given.length) return null;
  const overrides = overridesOf(instance);
  const before = overrides.find((each) => each.id === part.id)?.values ?? {};
  const values: Record<string, unknown> = { ...before };
  for (const [own, value] of given) {
    if (
      value === null ||
      value === undefined ||
      same(value, part.values[own])
    ) {
      delete values[own];
    } else {
      values[own] = structuredClone(value);
    }
  }
  const others = overrides.filter((each) => each.id !== part.id);
  const next = Object.keys(values).length
    ? [...others, { id: part.id, values }]
    : others;
  if (same(next, overrides)) return null;
  return withOverrides(
    photo,
    instance,
    next,
    'Change symbol instance',
    `override:${instance.id}:${part.id}`,
  );
}

/**
 * The instance `stepId` drawing as its original again: every part, or only
 * `part`. One undo; null when there is nothing to reset.
 */
export function resetInstance(
  photo: PhotoDocument,
  stepId: string,
  part?: string,
): Edit<string> | null {
  const instance = photo.steps.find((step) => step.id === stepId);
  if (instance?.toolId !== INSTANCE_TOOL) return null;
  const overrides = overridesOf(instance);
  const next = part ? overrides.filter((each) => each.id !== part) : [];
  if (next.length === overrides.length) return null;
  return withOverrides(photo, instance, next, 'Reset symbol instance');
}
