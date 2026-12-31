import {
  effectProps,
  isMoreEffect,
  type MoreEffect,
  normalizeProps,
  type PropSchema,
  type PropSet,
  STYLE_PROPS,
  STYLE_SWITCHES,
  type StyleEffect,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { onOwnLayer } from '../mask/only-below';
import { isStepLocked, onlyThingOn, ownStepOf, stepOf } from '../read';
import { listedOf } from './layer-list';
import { isThingStep } from './thing-step';

/*
 * The effects of a layer in the list (its layer style), as a list of its
 * own: each effect with its settings, several of some, the upper drawn over
 * the ones under it. They are kept on the layer's own step: the first of a
 * kind in its values, the others of it in `styleMore`.
 */

/** Which of a layer's effects: the kind, and which of that kind, the upper first. */
export type EffectAt = { effect: StyleEffect; at: number };

export type LayerEffect = EffectAt & {
  /** Its settings by their names, all of them. */
  values: Readonly<Record<string, unknown>>;
  hidden: boolean;
};

export type LayerEffects = {
  /** The step they are kept on; null while the layer has no place for them yet. */
  holder: string | null;
  list: LayerEffect[];
  /** None of them is drawn. */
  hidden: boolean;
  /** They grow and shrink with the layer. */
  scales: boolean;
};

/** The kinds from the upper down, as they are drawn. */
export const EFFECT_ORDER: readonly StyleEffect[] = [
  'styleBevel',
  'styleStroke',
  'styleInnerShadow',
  'styleInnerGlow',
  'styleSatin',
  'styleOverlay',
  'styleGradient',
  'stylePattern',
  'styleGlow',
  'styleShadow',
];

type Kept = Omit<PropSet, 'of'>;

const PROPS = new Map<StyleEffect, PropSchema>(
  STYLE_SWITCHES.map((effect) => [effect, effectProps(effect)]),
);
const propsOf = (effect: StyleEffect): PropSchema => PROPS.get(effect) ?? {};

/** The step a layer's effects are kept on; undefined for one that has none: the photo, a correction. */
function holderOf(photo: PhotoDocument, id: string): Step | undefined {
  const group = photo.groups[id];
  return group?.board && !group.adjusts ? ownStepOf(photo, id) : undefined;
}

/** Whether a layer can have effects: one in the list, or a thing that would get a layer of its own for them. */
export function takesLayerEffects(photo: PhotoDocument, id: string): boolean {
  const [listed = id] = listedOf(photo, [id]);
  if (holderOf(photo, listed)) return true;
  const step = stepOf(photo, listed);
  return !!step && isThingStep(step);
}

/** Each effect of a kind a step has, in what it keeps of it. */
function keptOf({ values, links = {} }: Step, effect: StyleEffect): Kept[] {
  const own = Object.keys(propsOf(effect));
  const pick = <Value>(from: Readonly<Record<string, Value>>) =>
    Object.fromEntries(
      own.flatMap((key) => (key in from ? [[key, from[key]]] : [])),
    );
  const more = (values.styleMore ?? []) as PropSet[];
  return [
    ...(values[effect] === true
      ? [{ values: pick(values), links: pick(links) }]
      : []),
    ...more.flatMap(({ of, ...kept }) => (of === effect ? [kept] : [])),
  ];
}

/** The step with those effects of a kind and no others. */
function withKept(step: Step, effect: StyleEffect, kept: Kept[]): Step {
  const own = propsOf(effect);
  const without = <Value>(from: Readonly<Record<string, Value>>) =>
    Object.fromEntries(Object.entries(from).filter(([key]) => !(key in own)));
  const [first, ...rest] = kept;
  const more = ((step.values.styleMore ?? []) as PropSet[]).filter(
    ({ of }) => of !== effect,
  );
  const links = { ...without(step.links ?? {}), ...first?.links };
  const { links: _links, ...others } = step;
  return {
    ...others,
    values: {
      ...without(step.values),
      ...first?.values,
      [effect]: !!first,
      styleMore: [
        ...more,
        ...rest.map(({ values, links: follows }) => ({
          of: effect,
          values,
          ...(follows && Object.keys(follows).length ? { links: follows } : {}),
        })),
      ],
    },
    ...(Object.keys(links).length ? { links } : {}),
  };
}

const effectsIn = (step: Step): LayerEffects => ({
  holder: step.id,
  list: EFFECT_ORDER.flatMap((effect) =>
    keptOf(step, effect).map((kept, at): LayerEffect => {
      const values = normalizeProps(propsOf(effect), kept.values);
      return { effect, at, values, hidden: values[`${effect}Hidden`] === true };
    }),
  ),
  hidden: step.values.styleHidden === true,
  scales: step.values.styleScales === true,
});

/** Whether a step keeps any effect, hidden or not. */
export const hasEffects = ({ values }: Pick<Step, 'values'>): boolean =>
  STYLE_SWITCHES.some((effect) => values[effect] === true) ||
  (Array.isArray(values.styleMore) && values.styleMore.length > 0);

/** A layer's effects, by its id in the list or a thing's on it; null for one that has no place for them. */
export function layerEffects(
  photo: PhotoDocument,
  id: string,
): LayerEffects | null {
  const [listed = id] = listedOf(photo, [id]);
  const holder = holderOf(photo, listed);
  if (holder) return effectsIn(holder);
  return takesLayerEffects(photo, id)
    ? { holder: null, list: [], hidden: false, scales: false }
    : null;
}

/** What is done with the effects of layers. */
export type LayerEffectsChange =
  /** One more, over those of its kind; of a kind there is one of, that one anew. */
  | { do: 'add'; effect: StyleEffect; values?: Record<string, unknown> }
  | ({ do: 'set'; values: Record<string, unknown> } & EffectAt)
  | ({ do: 'hide'; hidden: boolean } & EffectAt)
  | ({ do: 'remove' } & EffectAt)
  /** Another like it, right over it. */
  | ({ do: 'copy' } & EffectAt)
  /** Among those of its kind, 0 the upper. */
  | ({ do: 'move'; to: number } & EffectAt)
  | { do: 'hide-all'; hidden: boolean }
  | { do: 'scales'; scales: boolean }
  /** Those copied from a layer, in place of the ones there. */
  | { do: 'paste'; effects: CopiedEffects }
  | { do: 'clear' };

/** A layer's effects, to be put on others. */
export type CopiedEffects = {
  values: Readonly<Record<string, unknown>>;
  links: Readonly<Record<string, string>>;
};

const ALL_KEYS = new Set(
  // Its Fill, what it cuts through and when it shows are how it is laid.
  Object.keys(STYLE_PROPS).filter(
    (key) => !/^style(Fill|Knockout|BlendIf)/.test(key),
  ),
);

/** What a layer's effects are, to paste; null for one that has none. */
export function copyLayerEffects(
  photo: PhotoDocument,
  id: string,
): CopiedEffects | null {
  const [listed = id] = listedOf(photo, [id]);
  const holder = holderOf(photo, listed);
  if (!holder || !effectsIn(holder).list.length) return null;
  const of = <Value>(from: Readonly<Record<string, Value>> = {}) =>
    Object.fromEntries(
      Object.entries(from).filter(([key]) => ALL_KEYS.has(key)),
    );
  return { values: of(holder.values), links: of(holder.links) };
}

function put(step: Step, { values, links }: CopiedEffects): Step {
  const others = <Value>(from: Readonly<Record<string, Value>> = {}) =>
    Object.fromEntries(
      Object.entries(from).filter(([key]) => !ALL_KEYS.has(key)),
    );
  const { links: had, ...rest } = step;
  const follows = { ...others(had), ...links };
  return {
    ...rest,
    values: { ...others(step.values), ...values },
    ...(Object.keys(follows).length ? { links: follows } : {}),
  };
}

/** What an effect starts as here: its light with the others', and growing with its layer. */
const LIGHT_SWITCHES = new Set([
  'styleShadowGlobal',
  'styleInnerShadowGlobal',
  'styleBevelGlobal',
]);

function changed(step: Step, change: LayerEffectsChange): Step | null {
  switch (change.do) {
    case 'hide-all':
      return withValue(step, 'styleHidden', change.hidden);
    case 'scales':
      return withValue(step, 'styleScales', change.scales);
    case 'paste':
      return put(step, change.effects);
    case 'clear':
      return effectsIn(step).list.length
        ? put(step, { values: {}, links: {} })
        : null;
    case 'add': {
      const { effect, values = {} } = change;
      const kept = keptOf(step, effect);
      const light = `${effect}Global`;
      const first = !effectsIn(step).list.length;
      const made = {
        values: {
          ...(LIGHT_SWITCHES.has(light) ? { [light]: true } : {}),
          ...values,
        },
      };
      const next = withKept(
        step,
        effect,
        isMoreEffect(effect) ? [made, ...kept] : [made],
      );
      return first
        ? { ...next, values: { ...next.values, styleScales: true } }
        : next;
    }
  }
  const { effect, at } = change;
  const kept = keptOf(step, effect);
  const one = kept[at];
  if (!one) return null;
  const next = [...kept];
  switch (change.do) {
    case 'remove':
      next.splice(at, 1);
      break;
    case 'copy':
      if (!isMoreEffect(effect)) return null;
      next.splice(at, 0, structuredClone(one));
      break;
    case 'move': {
      const to = Math.max(0, Math.min(kept.length - 1, change.to));
      if (to === at) return null;
      next.splice(at, 1);
      next.splice(to, 0, one);
      break;
    }
    default: {
      const values =
        change.do === 'hide'
          ? { [`${effect}Hidden`]: change.hidden }
          : change.values;
      next[at] = { ...one, values: { ...one.values, ...values } };
    }
  }
  return withKept(step, effect, next);
}

const withValue = (step: Step, key: string, value: boolean): Step | null =>
  (step.values[key] === true) === value
    ? null
    : { ...step, values: { ...step.values, [key]: value } };

const nameOf = (effect: StyleEffect): string => STYLE_PROPS[effect].label;

function labelOf(change: LayerEffectsChange): string {
  switch (change.do) {
    case 'add':
      return `Add ${nameOf(change.effect)}`;
    case 'set':
      return `${nameOf(change.effect)} settings`;
    case 'hide':
      return `${change.hidden ? 'Hide' : 'Show'} ${nameOf(change.effect)}`;
    case 'remove':
      return `Remove ${nameOf(change.effect)}`;
    case 'copy':
      return `Duplicate ${nameOf(change.effect)}`;
    case 'move':
      return `Move ${nameOf(change.effect)}`;
    case 'hide-all':
      return change.hidden ? 'Hide effects' : 'Show effects';
    case 'scales':
      return 'Effects grow with the layer';
    case 'paste':
      return 'Paste effects';
    case 'clear':
      return 'Clear effects';
  }
}

/**
 * Changes the effects of layers, by their ids in the list or of things on
 * them: one undo, a value dragged one too. A thing that shares its layer
 * gets one of its own first. Locked layers, and those with no place for
 * effects, are left; null when nothing changes.
 */
export function changeLayerEffects(
  photo: PhotoDocument,
  ids: readonly string[],
  change: LayerEffectsChange,
): Edit | null {
  let now = photo;
  const holders = new Map<string, Step>();
  for (const id of listedOf(photo, ids)) {
    const first = ownStepOf(now, id) ?? stepOf(now, id);
    if (!first || isStepLocked(now, first)) continue;
    let holder = holderOf(now, id);
    if (!holder && takesLayerEffects(now, id)) {
      if (change.do !== 'add' && change.do !== 'paste') continue;
      const thing = stepOf(now, id);
      const made = thing && onOwnLayer(now, thing);
      if (!made) continue;
      now = made.photo;
      holder = holderOf(now, made.boardId);
    }
    const next = holder && changed(holder, change);
    if (holder && next) holders.set(holder.id, next);
  }
  if (!holders.size) return null;
  const live = change.do === 'set';
  return {
    label: labelOf(change),
    steps: now.steps.map((step) => holders.get(step.id) ?? step),
    ...(now.groups === photo.groups ? {} : { groups: now.groups }),
    selection: photo.selection,
    ...(live
      ? {
          live,
          key: `effects:${[...holders.keys()].join()}:${change.effect}.${change.at}:${Object.keys(change.values).join()}`,
        }
      : {}),
    result: undefined,
  };
}

/** How many effects in the document use its light. */
export const litEffects = (photo: Pick<PhotoDocument, 'steps'>): number =>
  photo.steps.reduce(
    (count, step) =>
      count +
      effectsIn(step).list.filter(
        ({ effect, values }) => values[`${effect}Global`] === true,
      ).length,
    0,
  );

/* ---------- growing with the layer ---------- */

/** Every length of the effects, by its name: a share of the picture's shorter side. */
const LENGTHS = Object.entries(STYLE_PROPS).flatMap(([key, prop]) =>
  prop.type === 'number' && 'of' in prop && prop.of ? [key] : [],
);

function grown(
  values: Readonly<Record<string, unknown>>,
  ratio: number,
  on: readonly StyleEffect[],
): Record<string, unknown> {
  const next = { ...values };
  const schema: PropSchema = STYLE_PROPS;
  for (const key of LENGTHS) {
    if (!on.some((effect) => key.startsWith(effect))) continue;
    next[key] = Number(values[key] ?? schema[key].default) * ratio;
  }
  return next;
}

/** A step's effects `ratio` times as large. */
function scaledEffects(step: Step, ratio: number): Step {
  const on = STYLE_SWITCHES.filter((effect) => step.values[effect] === true);
  const more = (step.values.styleMore ?? []) as PropSet[];
  return {
    ...step,
    values: {
      ...grown(step.values, ratio, on),
      ...(more.length
        ? {
            styleMore: more.map((each) => ({
              ...each,
              values: grown(each.values, ratio, [each.of as MoreEffect]),
            })),
          }
        : {}),
    },
  };
}

type Sized = { width: number; height: number };

const sizeOf = (step: Step | undefined): number | null => {
  const box = step?.values.placement as Sized | undefined;
  const area = box ? Math.abs(box.width * box.height) : 0;
  return area > 0 ? Math.sqrt(area) : null;
};

/** How many times as large a layer is drawn after an edit as before: all that is on it alike, else 1. */
function growthOf(
  before: Pick<PhotoDocument, 'steps' | 'groups'>,
  after: Pick<PhotoDocument, 'steps' | 'groups'>,
  id: string,
): number {
  const alone = onlyThingOn(after, id);
  const things = alone
    ? [alone]
    : after.steps.filter((step) => step.groupId === id && isThingStep(step));
  let growth: number | null = null;
  for (const thing of things) {
    const was = sizeOf(stepOf(before, thing.id));
    const now = sizeOf(thing);
    if (!was || !now) return 1;
    const ratio = now / was;
    if (growth !== null && Math.abs(ratio / growth - 1) > 1e-6) return 1;
    growth = ratio;
  }
  return growth ?? 1;
}

/**
 * The document after an edit with the effects that grow with their layer as
 * much larger as it got (Photoshop's Scale Effects, by itself). Those the
 * edit set itself are as it set them.
 */
export function withGrownEffects<Doc extends PhotoDocument>(
  before: PhotoDocument,
  after: Doc,
): Doc {
  if (!after.steps.some(({ values }) => values.styleScales === true)) {
    return after;
  }
  const had = new Map(before.steps.map((step) => [step.id, step]));
  let changed = false;
  const steps = after.steps.map((step) => {
    if (step.values.styleScales !== true || !step.groupId) return step;
    if (had.get(step.id)?.values !== step.values) return step;
    const ratio = growthOf(before, after, step.groupId);
    if (Math.abs(ratio - 1) < 1e-9) return step;
    changed = true;
    return scaledEffects(step, ratio);
  });
  return changed ? { ...after, steps } : after;
}
