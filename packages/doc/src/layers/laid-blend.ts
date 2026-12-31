import type { PhotoDocument, Step } from '../document';
import { aloneThings, BOARD_TOOL } from '../read';
import { isThingStep } from './thing-step';

/*
 * How the only thing on a layer mixes with what is under that layer. A
 * layer is drawn on a clear board of its own, where a thing's Multiply has
 * nothing to multiply; to people that layer is the thing, so its blend is
 * how the layer is laid.
 */

export const NORMAL = 'source-over';

type Layers = Pick<PhotoDocument, 'steps' | 'groups'>;

const known = new WeakMap<
  readonly Step[],
  { groups: Layers['groups']; laid: ReadonlyMap<string, string> }
>();

const blendOf = (step: Step | undefined): string => {
  const blend = step?.values.blend;
  return typeof blend === 'string' ? blend : NORMAL;
};

/**
 * The blend each layer takes from the only thing on it, by the layer's id
 * and that thing's; none where the layer has one of its own. In one pass,
 * kept for as long as the steps are.
 */
export function laidBlends({
  steps,
  groups,
}: Layers): ReadonlyMap<string, string> {
  const before = known.get(steps);
  if (before?.groups === groups) return before.laid;
  const own = new Map<string, Step>();
  const things = new Map<string, Step>();
  const alone = aloneThings({ steps, groups });
  for (const step of steps) {
    if (step.toolId === BOARD_TOOL) {
      if (step.groupId) own.set(step.groupId, step);
    } else {
      const id = alone.get(step.id);
      if (id && isThingStep(step)) things.set(id, step);
    }
  }
  const laid = new Map<string, string>();
  for (const [id, thing] of things) {
    const group = groups[id];
    if (group.adjusts || group.passThrough) continue;
    const blend = blendOf(thing);
    if (blend === NORMAL || blendOf(own.get(id)) !== NORMAL) continue;
    laid.set(id, blend);
    laid.set(thing.id, blend);
  }
  known.set(steps, { groups, laid });
  return laid;
}

/** The blend a step takes or gives, of `laidBlends`: a layer's own step's by the layer. */
export const blendLaid = (laid: ReadonlyMap<string, string>, step: Step) =>
  laid.get(step.toolId === BOARD_TOOL ? (step.groupId ?? '') : step.id);

/** A step's layers as they are laid: a layer by its only thing's blend, that thing plain on it. */
export function asLaid<Layer extends { props: Record<string, unknown> }>(
  photo: Layers,
  step: Step,
  layers: readonly Layer[],
): readonly Layer[] {
  const board = step.toolId === BOARD_TOOL;
  const blend = blendLaid(laidBlends(photo), step);
  if (!blend) return layers;
  return layers.map((layer) => ({
    ...layer,
    props: { ...layer.props, blend: board ? blend : NORMAL },
  }));
}
