import { getLayerSpec, isStyled, layerKindOf, sameData } from '@photo/engine';
import {
  HOLDS,
  type Hold,
  type LayerMark,
  type PhotoDocument,
  type Step,
  type StepGroup,
} from '../document';
import type { Edit } from '../edit';
import { duplicate, removeGroup, removeStep } from '../edits';
import {
  BOARD_TOOL,
  groupChain,
  groupWithin,
  inGroup,
  isStepLocked,
  listedAs,
  onlyThingOn,
  ownStepOf,
} from '../read';
import { unitOf, unitSteps } from '../retouch/bake';
import { NORMAL } from './laid-blend';
import { layerName } from './layer-name';

/*
 * What the layers' list does to one layer or to several at once, each one
 * undo: hide, lock, take away, copy, how they are laid, what they are
 * called and the color they are marked with. Ids are steps' or layers'; the
 * only thing on a layer stands for that layer, as it is listed.
 */

/** The layers `ids` stand for, each once, without what is in another of them. */
export function listedOf(
  photo: PhotoDocument,
  ids: readonly string[],
): string[] {
  const steps = new Map(photo.steps.map((step) => [step.id, step]));
  const all = [...new Set(ids.map((id) => listedAs(photo, id)))].filter(
    (id) => photo.groups[id] || steps.has(id),
  );
  const groups = new Set(all.filter((id) => photo.groups[id]));
  return all.filter((id) => {
    const chain = photo.groups[id]
      ? groupChain(photo.groups, id).slice(1)
      : groupChain(photo.groups, steps.get(id)?.groupId);
    return !chain.some((each) => groups.has(each));
  });
}

/** The step that stands for a listed layer: a thing, or the layer's own. */
const stepFor = (photo: PhotoDocument, id: string): Step | undefined =>
  photo.steps.find((step) => step.id === id) ??
  onlyThingOn(photo, id) ??
  ownStepOf(photo, id) ??
  photo.steps.find((step) => step.groupId === id);

/** What a listed layer is called. */
export const nameFor = (photo: PhotoDocument, id: string): string => {
  const step = stepFor(photo, id);
  return photo.groups[id]?.name || (step ? layerName(photo, step) : 'Layer');
};

/** An edit of layers by name: the one's, or how many. */
export const ofLayers = (
  photo: PhotoDocument,
  ids: readonly string[],
): string =>
  ids.length === 1 ? nameFor(photo, ids[0]) : `${ids.length} layers`;

type Changed = Partial<
  Pick<Step & StepGroup, 'enabled' | 'locked' | 'holds' | 'tie'>
>;

/** The listed layers `ids` with `change` on each: on a layer, or on a step in none of its own. */
export function withEach(
  photo: PhotoDocument,
  ids: readonly string[],
  change: Changed | ((layer: Step | StepGroup) => Partial<Step & StepGroup>),
): Pick<PhotoDocument, 'steps' | 'groups'> | null {
  const of = (layer: Step | StepGroup) =>
    typeof change === 'function' ? change(layer) : change;
  const wanted = new Set(ids);
  let changed = false;
  const next = <Layer extends Step | StepGroup>(layer: Layer): Layer => {
    if (!wanted.has(layer.id)) return layer;
    const with_ = of(layer);
    const differs = Object.entries(with_).some(
      ([key, value]) =>
        ((layer as Record<string, unknown>)[key] ?? undefined) !== value,
    );
    if (!differs) return layer;
    changed = true;
    const made = { ...layer, ...with_ };
    // What is none isn't kept.
    for (const key of Object.keys(with_)) {
      if ((made as Record<string, unknown>)[key] === undefined) {
        delete (made as Record<string, unknown>)[key];
      }
    }
    return made as Layer;
  };
  const steps = photo.steps.map(next);
  const groups = Object.fromEntries(
    Object.entries(photo.groups).map(([id, group]) => [id, next(group)]),
  );
  return changed ? { steps, groups } : null;
}

/** Whether a listed layer itself is shown, whatever it is in. */
const isOn = (photo: PhotoDocument, id: string): boolean =>
  photo.groups[id]?.enabled ??
  photo.steps.find((step) => step.id === id)?.enabled ??
  true;

/** Hides layers, or shows them again: all of them hidden while any is shown, unless `on` says. */
export function showLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  on?: boolean,
): Edit | null {
  const listed = listedOf(photo, ids);
  const enabled = on ?? !listed.some((id) => isOn(photo, id));
  const made = withEach(photo, listed, { enabled });
  return (
    made && {
      label: `${enabled ? 'Show' : 'Hide'} ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** Locks layers, or unlocks them when they all are, unless `on` says. */
export function lockLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  on?: boolean,
): Edit | null {
  const listed = listedOf(photo, ids);
  const isLocked = (id: string) =>
    !!(photo.groups[id] ?? photo.steps.find((step) => step.id === id))?.locked;
  const locked = on ?? !listed.every(isLocked);
  const made = withEach(photo, listed, { locked: locked || undefined });
  return (
    made && {
      label: `${locked ? 'Lock' : 'Unlock'} ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** What a listed layer itself has locked in part. */
export const holdsOf = (photo: PhotoDocument, id: string): readonly Hold[] =>
  (photo.groups[id] ?? photo.steps.find((step) => step.id === id))?.holds ?? [];

const HELD: Record<Hold, string> = {
  place: 'the place of',
  content: 'what is on',
  clear: 'the clear parts of',
};

/** Locks where layers are, what is drawn on them or what is clear on them; free again when they all have it, unless `on` says. */
export function holdLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  hold: Hold,
  on?: boolean,
): Edit | null {
  const listed = listedOf(photo, ids);
  const held = on ?? !listed.every((id) => holdsOf(photo, id).includes(hold));
  const made = withEach(photo, listed, ({ holds = [] }) => {
    const next = HOLDS.filter((each) =>
      each === hold ? held : holds.includes(each),
    );
    return sameData(next, holds)
      ? {}
      : { holds: next.length ? next : undefined };
  });
  return (
    made && {
      label: `${held ? 'Lock' : 'Unlock'} ${HELD[hold]} ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/**
 * Shows only layers `ids`: every other hidden, but what they are in and the
 * photo's own settings. Null when nothing else is shown; `shownAs` brings
 * back what was.
 */
export function showOnly(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit | null {
  const listed = listedOf(photo, ids);
  const stays = new Set<string>(listed);
  for (const id of listed) {
    const step = photo.steps.find((each) => each.id === id);
    for (const each of groupChain(photo.groups, step?.groupId ?? id)) {
      stays.add(each);
    }
  }
  const isWithin = (step: Step) =>
    listed.some((id) => step.id === id || inGroup(photo, step, id));
  const hidden: string[] = [];
  for (const group of Object.values(photo.groups)) {
    const inside = listed.some((id) => groupWithin(photo, group.id, id));
    if (!stays.has(group.id) && !inside && group.enabled) hidden.push(group.id);
  }
  for (const step of photo.steps) {
    if (!step.enabled || step.toolId === BOARD_TOOL || isWithin(step)) continue;
    // Beside them on a layer that stays, or in the stack over the photo's own.
    const { groupId } = step;
    if (groupId ? stays.has(groupId) : !!unitOf(photo, step.id)) {
      hidden.push(step.id);
    }
  }
  const made = withEach(photo, [...hidden, ...listed], ({ id }) => ({
    enabled: stays.has(id),
  }));
  return (
    made && {
      label: `Show only ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** Which layers are shown, by id: for `shownAs`. */
export const shownNow = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): Record<string, boolean> =>
  Object.fromEntries(
    [...photo.steps, ...Object.values(photo.groups)].map(({ id, enabled }) => [
      id,
      enabled,
    ]),
  );

/** Layers shown as they were (`shownNow`); those made since stay as they are. */
export function shownAs(
  photo: PhotoDocument,
  shown: Record<string, boolean>,
): Edit | null {
  const made = withEach(photo, Object.keys(shown), ({ id }) => ({
    enabled: shown[id],
  }));
  return (
    made && {
      label: 'Show the other layers',
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** Takes layers away together, but for locked ones. */
export function removeLayers(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit | null {
  const listed = listedOf(photo, ids).filter((id) => !isLayerLocked(photo, id));
  const [id] = listed;
  if (!id) return null;
  if (listed.length === 1) {
    const made = photo.groups[id]
      ? removeGroup(photo, id)
      : removeStep(
          photo,
          photo.steps.findIndex((step) => step.id === id),
        );
    return made;
  }
  const gone = new Set(
    listed.flatMap((each) => {
      const unit = unitOf(photo, each);
      return unit ? unitSteps(unit).map((step) => step.id) : [];
    }),
  );
  return {
    label: `Remove ${ofLayers(photo, listed)}`,
    steps: photo.steps.filter((step) => !gone.has(step.id)),
    selection: { kind: 'output' },
    result: undefined,
  };
}

/** Whether a listed layer is locked, itself or by one it is in. */
export function isLayerLocked(photo: PhotoDocument, id: string): boolean {
  const step = stepFor(photo, listedAs(photo, id));
  return !!step && isStepLocked(photo, step);
}

/** Copies of layers, each right over its own; the result is what stands for the copies. */
export function duplicateLayers(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit<string[]> | null {
  const listed = listedOf(photo, ids);
  if (!listed.length) return null;
  let now = photo;
  const result: string[] = [];
  let last: Edit | null = null;
  for (const id of listed) {
    last = duplicate(
      now,
      now.groups[id]
        ? { kind: 'group', groupId: id }
        : { kind: 'step', stepId: id },
    );
    if (!last) continue;
    now = {
      ...now,
      steps: last.steps,
      groups: last.groups ?? now.groups,
    };
    const { selection } = last;
    if (selection.kind === 'step') result.push(selection.stepId);
    if (selection.kind === 'group') result.push(selection.groupId);
  }
  if (!last) return null;
  return {
    label: `Duplicate ${ofLayers(photo, listed)}`,
    steps: now.steps,
    groups: now.groups,
    selection: last.selection,
    result,
  };
}

/** How a layer is laid on what is under it. */
export type LayerMix = { opacity: number; blend: string };

const mixIn = (step: Step | undefined): LayerMix => ({
  opacity: typeof step?.values.opacity === 'number' ? step.values.opacity : 100,
  blend: typeof step?.values.blend === 'string' ? step.values.blend : NORMAL,
});

/**
 * Which step holds how a layer is laid: the only thing on it, but for a
 * layer that already has its own, or a style that opacity takes along.
 */
function holderOf(own: Step | undefined, thing: Step | undefined) {
  if (!own || !thing) return own;
  const { opacity, blend } = mixIn(own);
  return opacity !== 100 || blend !== NORMAL || isStyled(own.values)
    ? own
    : thing;
}

/** A layer as it is listed: its step (its own, for a layer) and the only thing on it. */
const partsOf = (photo: PhotoDocument, id: string) =>
  photo.groups[id]
    ? { step: ownStepOf(photo, id), thing: onlyThingOn(photo, id) }
    : { step: photo.steps.find((step) => step.id === id) };

/** How a layer of the list is laid: its own way, with that of the only thing on it; null where it has none. */
export function mixOfNode({
  step,
  thing,
}: {
  step?: Step;
  thing?: Step;
}): LayerMix | null {
  const holder = holderOf(step, thing);
  if (getLayerSpec(layerKindOf(holder?.toolId ?? '') ?? '')?.role !== 'pixel') {
    return null;
  }
  const mix = mixIn(holder);
  if (!thing || thing === holder) return mix;
  const inner = mixIn(thing);
  return {
    opacity: Math.round((mix.opacity * inner.opacity) / 100),
    blend: mix.blend === NORMAL ? inner.blend : mix.blend,
  };
}

/** How the layer an id stands for is laid. */
export const mixOfLayer = (photo: PhotoDocument, id: string): LayerMix | null =>
  mixOfNode(partsOf(photo, listedAs(photo, id)));

/** How layers are laid, all of them set alike; dragged values merge into one undo. */
export function mixLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  mix: Partial<LayerMix>,
): Edit | null {
  const listed = listedOf(photo, ids);
  const values = new Map<string, Partial<LayerMix>>();
  for (const id of listed) {
    const { step, thing } = { thing: undefined, ...partsOf(photo, id) };
    const holder = holderOf(step, thing);
    if (!holder) continue;
    values.set(holder.id, mix);
    // One place says it from then on.
    if (thing && thing !== holder) {
      values.set(thing.id, {
        ...(mix.opacity === undefined ? {} : { opacity: 100 }),
        ...(mix.blend === undefined ? {} : { blend: NORMAL }),
      });
    }
  }
  let changed = false;
  const steps = photo.steps.map((step) => {
    const set = values.get(step.id);
    if (!set) return step;
    const now = mixIn(step);
    if (
      Object.entries(set).every(
        ([key, value]) => now[key as keyof LayerMix] === value,
      )
    ) {
      return step;
    }
    changed = true;
    return { ...step, values: { ...step.values, ...set } };
  });
  if (!changed) return null;
  return {
    label:
      listed.length === 1
        ? `${ofLayers(photo, listed)} settings`
        : `Mix ${ofLayers(photo, listed)}`,
    steps,
    selection: photo.selection,
    key: `mix:${Object.keys(mix).join()}:${listed.join()}`,
    live: true,
    result: undefined,
  };
}

/**
 * What a layer is called; with nothing, what it is. The name of the only
 * thing on a layer is that layer's.
 */
export function nameLayer(
  photo: PhotoDocument,
  id: string,
  name: string,
): Edit | null {
  const listed = listedAs(photo, id);
  const was = nameFor(photo, listed);
  const given = name.trim();
  const group = photo.groups[listed];
  const step = stepFor(photo, listed);
  const made = withEach(photo, [listed], () => ({
    name:
      given ||
      (group
        ? (step &&
            layerName({ steps: [], groups: {} }, { ...step, name: '' })) ||
          group.name
        : undefined),
  }));
  return (
    made && {
      label: `Rename ${was}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** The color layers are marked with in the list; null takes it off. */
export function markLayers(
  photo: PhotoDocument,
  ids: readonly string[],
  mark: LayerMark | null,
): Edit | null {
  const listed = listedOf(photo, ids);
  const made = withEach(photo, listed, () => ({ mark: mark ?? undefined }));
  return (
    made && {
      label: `Mark ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** The mark of a listed layer. */
export const markOf = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): LayerMark | undefined =>
  (photo.groups[id] ?? photo.steps.find((step) => step.id === id))?.mark;
