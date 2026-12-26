import {
  areaAssets,
  areaLayerIds,
  defaultValues,
  getLayerSpec,
  normalizeArea,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, photoFields } from './edit';
import { copySteps } from './edits';
import { CUTOUT_TOOL } from './mask-parts';
import { holdsCutout, keepsSelected, ownKeys, sentPhoto } from './mask-sent';
import { maskOf, ownStep } from './own';
import { ownValue } from './own-values';
import { photosRead } from './photo-refs';
import { RAW_TOOL } from './read';

/*
 * Copying chosen settings from one photo to others, as Lightroom's Sync
 * Settings: only white balance and tone, say, never the crop. A photo's own
 * settings are its steps on no layer (the develop settings: Adjust, Tone,
 * a LUT, the crop …); what is on layers (text, shapes, pictures, adjustment
 * layers) is one part of its own. The target gets the source's settings for
 * each part chosen, and loses its own there: a part the source has nothing
 * in is reset.
 */

/** What can be synced, in the order a Sync dialog lists them. */
export const SYNC_PARTS = [
  'white-balance',
  'tone',
  'profile',
  'presence',
  'color',
  'detail',
  'lens',
  'effects',
  'masks',
  'retouch',
  'crop',
  'canvas',
  'output',
  'layers',
] as const;

export type SyncPart = (typeof SYNC_PARTS)[number];

/** Each part, as a person reads it. */
export const SYNC_PART_NAMES: Record<SyncPart, string> = {
  'white-balance': 'White balance',
  tone: 'Tone',
  profile: 'Treatment and profile',
  presence: 'Presence',
  color: 'Color',
  detail: 'Detail',
  lens: 'Lens corrections',
  effects: 'Effects',
  masks: 'Masking',
  retouch: 'Retouching',
  crop: 'Crop and straighten',
  canvas: 'Size and canvas',
  output: 'Export settings',
  layers: 'Layers',
};

/**
 * The Adjust layer holds settings of three parts (Lightroom's Basic panel):
 * its values are synced by part, the layer kept.
 */
const SPLIT: Record<string, Partial<Record<SyncPart, readonly string[]>>> = {
  adjust: {
    'white-balance': ['temperature', 'tint'],
    tone: ['exposure', 'brightness', 'contrast'],
    profile: ['profile', 'profileAmount'],
    presence: ['saturation', 'vibrance'],
  },
};

/** The part of each kind of the photo's own settings. */
const PART_OF: Record<string, SyncPart> = {
  balance: 'white-balance',
  tone: 'tone',
  levels: 'tone',
  curve: 'tone',
  presence: 'presence',
  hue: 'color',
  mixer: 'color',
  'color-grading': 'color',
  'color-balance': 'color',
  'selective-color': 'color',
  'channel-mixer': 'color',
  'black-white': 'color',
  'photo-filter': 'color',
  'gradient-map': 'color',
  lut: 'color',
  duotone: 'color',
  filter: 'color',
  match: 'color',
  sharpen: 'detail',
  denoise: 'detail',
  'lens-correction': 'lens',
  clone: 'retouch',
  heal: 'retouch',
  inpaint: 'retouch',
  patch: 'retouch',
  dodge: 'retouch',
  liquify: 'retouch',
  crop: 'crop',
  'perspective-crop': 'crop',
  transform: 'crop',
};

/**
 * Settings found on this photo only, never copied: a face's points are where
 * this photo's face is, a RAW is developed from its own camera data.
 */
const OWN = new Set(['face', 'raw']);

/** What Camera RAW sets, by the part Adjust and Tone have the same in. */
const RAW_PARTS: Record<string, SyncPart> = {
  exposure: 'tone',
  auto: 'tone',
  highlights: 'tone',
  temperature: 'white-balance',
  tint: 'white-balance',
};

/**
 * The values set on a photo's camera data that syncing `parts` of it (every
 * step when null) leaves behind: whoever asked is told, as they would take
 * them for copied.
 */
export function rawLeftBehind(
  source: Pick<PhotoDocument, 'steps' | 'groups'>,
  parts: readonly SyncPart[] | null,
): string[] {
  const tool = getTool(RAW_TOOL);
  if (!tool || !ownStep(source, RAW_TOOL)?.enabled) return [];
  const defaults = defaultValues(tool);
  return Object.entries(RAW_PARTS).flatMap(([key, part]) =>
    (!parts || parts.includes(part)) &&
    ownValue(source, RAW_TOOL, key) !== defaults[key]
      ? [key]
      : [],
  );
}

const kindOf = (step: Step) =>
  step.toolId.startsWith('layer:') ? step.toolId.slice(6) : null;

/**
 * Masks that hold this photo's own pixels or layers (a pixel mask, a clip):
 * a setting with one is this photo's, never copied.
 */
const HELD_MASKS = new Set(['pixels', 'layer']);

/**
 * Whether a step's mask is this photo's own: a pixel mask, a clip, or an
 * area holding this photo's pixels (an alpha channel loaded) or drawing
 * or sampling one of its layers. On another photo it would be the first
 * one's outline; what the area finds again (the sky, a color range) or
 * draws by itself (shapes, gradients, brush strokes) goes along.
 */
function heldMask(step: Step, mask: string): boolean {
  if (HELD_MASKS.has(mask)) return true;
  if (mask !== 'area') return false;
  const area = normalizeArea(step.values.maskSelection);
  return areaAssets(area).length > 0 || areaLayerIds(area).length > 0;
}

/**
 * The layer whose values are split by part (Adjust), for a step of the
 * photo's own: one with a mask is a local adjustment (Masking), whole.
 */
const splitOf = (step: Step) =>
  step.groupId || maskOf(step) ? undefined : SPLIT[kindOf(step) ?? ''];

/**
 * How a step is matched with another photo's: its kind, and whether it is
 * masked (a local adjustment is matched with the other's local ones).
 */
export const syncKey = (step: Step) =>
  maskOf(step) ? `${step.toolId} masked` : step.toolId;

/**
 * The part a step of the photo's own is synced with; null when it never is.
 * A setting with a mask is a local adjustment, Lightroom's Masking (its
 * mask found again on the other photo when it is one that looks: the sky,
 * the subject), unless it retouches or its mask is this photo's own.
 */
export function syncPartOf(step: Step): SyncPart | null {
  if (step.groupId) return 'layers';
  const kind = kindOf(step);
  if (!kind || OWN.has(kind)) return null;
  const mask = maskOf(step);
  // What it keeps is of its photo; on part of it, the rest is too.
  if (mask && keepsSelected(step)) return null;
  if (mask && PART_OF[kind] !== 'retouch') {
    if (heldMask(step, mask)) return null;
    const tool = getTool(step.toolId);
    return tool && !photoFields(tool).length ? 'masks' : null;
  }
  if (SPLIT[kind]) return null;
  const tool = getTool(step.toolId);
  // Steps that bring in other photos (a collage, a PDF's pages) stay.
  if (!tool || photoFields(tool).length) return null;
  // So does what was copied from one: that may be the very photo it goes to.
  if (photosRead([step]).length) return null;
  const known = PART_OF[kind];
  if (known) return known;
  const role = getLayerSpec(kind)?.role;
  if (role === 'output') return 'output';
  if (role === 'geometry') return 'canvas';
  return 'effects';
}

/** The parts a photo has settings in, as `syncSettings` would copy them. */
export function syncPartsOf(photo: PhotoDocument): SyncPart[] {
  const has = new Set<SyncPart>();
  for (const step of sentPhoto(photo).steps) {
    const part = syncPartOf(step);
    if (part) has.add(part);
    const split = splitOf(step);
    if (!split) continue;
    const tool = getTool(step.toolId);
    const defaults = tool ? defaultValues(tool) : {};
    for (const [name, props] of Object.entries(split)) {
      if (
        props?.some(
          (prop) =>
            step.values[prop] !== undefined &&
            step.values[prop] !== defaults[prop],
        )
      ) {
        has.add(name as SyncPart);
      }
    }
  }
  return SYNC_PARTS.filter((part) => has.has(part));
}

/** `copy` in place of the target's step: on the photo's side only if that was. */
function inPlaceOf(copy: Step, same: Step): Step {
  const { photoSide: _side, ...rest } = copy;
  return {
    ...rest,
    id: same.id,
    ...(same.locked ? { locked: true } : {}),
    ...(same.photoSide ? { photoSide: true as const } : {}),
  };
}

const copyOf = (step: Step): Step => ({
  ...structuredClone(step),
  id: crypto.randomUUID(),
});

/** `copy` with `own`'s values of its own (or none, without `own`). */
function keepingOwn(copy: Step, own: Step | undefined): Step {
  const keys = ownKeys(copy);
  if (!keys.length) return copy;
  const values = { ...copy.values };
  for (const key of keys) {
    if (own && key in own.values) values[key] = own.values[key];
    else delete values[key];
  }
  return { ...copy, values };
}

/**
 * Whether a photo's own step stays though the other has none like it: its
 * background taken away by hand, or any where the other's is one that
 * doesn't go (`holdsCutout`): it has one, only not one to send.
 */
const staysOwn = (step: Step, other: PhotoDocument): boolean =>
  step.toolId === CUTOUT_TOOL && (keepsSelected(step) || holdsCutout(other));

/**
 * The target with the source's settings of the parts chosen, as one edit
 * (one undo). The target's own steps of those parts are replaced in place
 * (one for one, in order), the rest of the source's go in where they stand
 * in the source (after the step its previous one became, or else under its
 * layers), and any the source has none of go. A split layer (Adjust) gets
 * only the chosen part's values. Null when nothing changes.
 */
export function syncSettings(
  target: PhotoDocument,
  from: PhotoDocument,
  parts: readonly SyncPart[],
  sourceName: string,
): Edit | null {
  const chosen = new Set(parts);
  if (!chosen.size) return null;
  // As it goes to another photo: what was found in it as what was looked for.
  const source = sentPhoto(from);
  let steps: Step[] = [...target.steps];
  let groups = target.groups;

  if (chosen.has('layers')) {
    // What is on layers: the source's layers in place of the target's.
    const layers = copySteps(
      {
        ...source,
        steps: source.steps.filter((step) => step.groupId),
      },
      sourceName,
    );
    const at = steps.findIndex((step) => step.groupId);
    const kept = steps.filter((step) => !step.groupId);
    const index = at < 0 ? kept.length : at;
    steps = [...kept.slice(0, index), ...layers.steps, ...kept.slice(index)];
    groups = layers.groups ?? {};
  }

  // Where the photo's own settings end: under its first layer.
  const end = () => {
    const at = steps.findIndex((step) => step.groupId);
    return at < 0 ? steps.length : at;
  };
  // Each source step the target has now, and the ones it is to get.
  const mapped = new Map<string, string>();
  const added: { from: string; step: Step }[] = [];

  for (const part of SYNC_PARTS) {
    if (!chosen.has(part) || part === 'layers') continue;
    const theirs = source.steps.filter((step) => syncPartOf(step) === part);
    const ours = steps.filter(
      (step) => !step.groupId && syncPartOf(step) === part,
    );
    // Step by step, by kind: the n-th of a kind replaces the n-th.
    const byKind = new Map<string, Step[]>();
    for (const step of ours) {
      byKind.set(syncKey(step), [...(byKind.get(syncKey(step)) ?? []), step]);
    }
    const replaced = new Set<string>();
    for (const step of theirs) {
      const same = byKind.get(syncKey(step))?.shift();
      const copy = keepingOwn(copyOf(step), same);
      if (same) {
        replaced.add(same.id);
        mapped.set(step.id, same.id);
        steps = steps.map((each) =>
          each.id === same.id ? inPlaceOf(copy, same) : each,
        );
      } else {
        added.push({ from: step.id, step: copy });
      }
    }
    const gone = new Set(
      ours
        .filter((step) => !replaced.has(step.id) && !staysOwn(step, from))
        .map((step) => step.id),
    );
    steps = steps.filter((step) => !gone.has(step.id));
  }

  // Split layers: only the chosen parts' values.
  for (const [kind, byPart] of Object.entries(SPLIT)) {
    const props = SYNC_PARTS.flatMap((part) =>
      chosen.has(part) ? (byPart[part] ?? []) : [],
    );
    if (!props.length) continue;
    const toolId = `layer:${kind}`;
    const tool = getTool(toolId);
    if (!tool) continue;
    const defaults = defaultValues(tool);
    const theirs = source.steps.find(
      (step) => step.toolId === toolId && !!splitOf(step),
    );
    const ours = steps.find(
      (step) => step.toolId === toolId && !!splitOf(step),
    );
    const values = Object.fromEntries(
      props.map((prop) => [prop, theirs?.values[prop] ?? defaults[prop]]),
    );
    if (ours) {
      if (theirs) mapped.set(theirs.id, ours.id);
      steps = steps.map((step) =>
        step.id === ours.id
          ? { ...step, values: { ...step.values, ...values } }
          : step,
      );
    } else if (theirs) {
      added.push({
        from: theirs.id,
        step: {
          id: crypto.randomUUID(),
          toolId,
          values: { ...defaults, ...values },
          enabled: theirs.enabled,
        },
      });
    }
  }

  // What the target gets, in the source's order: after the step the one
  // before it became, or before the one after it, or under the layers.
  const order = new Map(source.steps.map((step, index) => [step.id, index]));
  added.sort((a, b) => (order.get(a.from) ?? 0) - (order.get(b.from) ?? 0));
  const own = source.steps.filter((step) => !step.groupId);
  const placeOf = (from: string) => {
    const index = own.findIndex((step) => step.id === from);
    for (let i = index - 1; i >= 0; i--) {
      const at = steps.findIndex((step) => step.id === mapped.get(own[i].id));
      if (at >= 0) return at + 1;
    }
    for (let i = index + 1; i < own.length; i++) {
      const at = steps.findIndex((step) => step.id === mapped.get(own[i].id));
      if (at >= 0) return at;
    }
    return end();
  };
  for (const { from, step } of added) {
    const at = placeOf(from);
    steps = [...steps.slice(0, at), step, ...steps.slice(at)];
    mapped.set(from, step.id);
  }

  if (
    JSON.stringify(steps) === JSON.stringify(target.steps) &&
    groups === target.groups
  ) {
    return null;
  }
  return {
    label: `Sync settings from ${sourceName}`,
    steps,
    groups,
    selection: target.selection,
    result: undefined,
  };
}

/*
 * Auto Sync, as Lightroom's: while it is on, a change to one photo's
 * settings is carried onto the chosen others as it is made, value by value
 * (the slider moved, never the whole part: each photo keeps its own matched
 * exposure when the contrast moves). What is on layers is not carried: the
 * photos' layers are their own. The carried change is one edit, one undo,
 * on each photo.
 */

/**
 * Auto Sync's setting: changes to `from` go to `to` (every other open photo
 * when left out), of the parts given (every part but layers when left out).
 */
export type AutoSync = {
  from: string;
  to?: string[];
  parts?: SyncPart[];
};

/** A change Auto Sync carries: to the `nth` of the photo's own steps of a kind. */
export type CarriedChange = {
  toolId: string;
  /** Of the masked ones of that kind (local adjustments). */
  masked?: true;
  /** Which of the photo's own steps of that kind, 0 the first. */
  nth: number;
  /** The values set, by prop. */
  values: Record<string, unknown>;
  /** Shown or hidden. */
  enabled?: boolean;
  /** The step was added: one is added where there is none. */
  added?: true;
  /** The step was taken away. */
  removed?: true;
};

/** The part a value of a step is synced with; null when it never is. */
function partOfValue(step: Step, prop: string): SyncPart | null {
  const split = splitOf(step);
  if (!split) return syncPartOf(step);
  for (const [part, props] of Object.entries(split)) {
    if (props?.includes(prop)) return part as SyncPart;
  }
  return null;
}

const isSplit = (step: Step) => !!splitOf(step);

/** The photo's own steps Auto Sync works with. */
const carriedSteps = (photo: Pick<PhotoDocument, 'steps'>) =>
  photo.steps.filter((step) => {
    if (step.groupId) return false;
    const part = syncPartOf(step);
    return (part !== null && part !== 'layers') || isSplit(step);
  });

/** Which of `steps` of its kind `step` is. */
const nthOf = (steps: Step[], step: Step) =>
  steps.filter((each) => syncKey(each) === syncKey(step)).indexOf(step);

/** A carried change's kind, and whether it is of the masked ones. */
const kindOfChange = (step: Step) =>
  maskOf(step)
    ? { toolId: step.toolId, masked: true as const }
    : {
        toolId: step.toolId,
      };

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * What changed in a photo's own settings from `from` to `to`, to carry
 * onto other photos (Auto Sync): values set, steps added, hidden or taken
 * away, of the parts given (every part but layers when left out). Empty
 * when nothing is.
 */
export function carriedChanges(
  from: Pick<PhotoDocument, 'steps' | 'groups'>,
  to: Pick<PhotoDocument, 'steps' | 'groups'>,
  parts?: readonly SyncPart[],
): CarriedChange[] {
  // As they go to another photo: what was only found anew there didn't change.
  const [before, after] = [sentPhoto(from), sentPhoto(to)];
  const chosen = parts ? new Set(parts) : null;
  const allowed = (part: SyncPart | null) =>
    part !== null && part !== 'layers' && (!chosen || chosen.has(part));
  const was = carriedSteps(before);
  const now = carriedSteps(after);
  const changes: CarriedChange[] = [];

  /** A cutout there before and after, that goes to others only in one of them: it neither came nor went. */
  const isStill = ({ id, toolId }: Step) =>
    toolId === CUTOUT_TOOL &&
    from.steps.some((each) => each.id === id) &&
    to.steps.some((each) => each.id === id);

  for (const step of was) {
    if (now.some((each) => each.id === step.id) || isStill(step)) continue;
    const tool = getTool(step.toolId);
    if (!tool) continue;
    if (!isSplit(step) || !chosen) {
      if (isSplit(step) || allowed(syncPartOf(step))) {
        changes.push({
          ...kindOfChange(step),
          nth: nthOf(was, step),
          values: {},
          removed: true,
        });
      }
      continue;
    }
    // Adjust gone with only some of its parts chosen: those values to none.
    const defaults = defaultValues(tool);
    const values = Object.fromEntries(
      Object.keys(defaults)
        .filter(
          (prop) =>
            allowed(partOfValue(step, prop)) &&
            !same(step.values[prop], defaults[prop]),
        )
        .map((prop) => [prop, defaults[prop]]),
    );
    if (Object.keys(values).length) {
      changes.push({ ...kindOfChange(step), nth: nthOf(was, step), values });
    }
  }

  for (const step of now) {
    const tool = getTool(step.toolId);
    if (!tool) continue;
    const old =
      was.find((each) => each.id === step.id) ??
      (isStill(step)
        ? from.steps.find((each) => each.id === step.id)
        : undefined);
    const own = ownKeys(step);
    const base: Record<string, unknown> = old?.values ?? defaultValues(tool);
    const values = Object.fromEntries(
      Object.keys({ ...base, ...step.values })
        .filter(
          (prop) =>
            allowed(partOfValue(step, prop)) &&
            !own.includes(prop) &&
            !same(step.values[prop], base[prop]),
        )
        .map((prop) => [prop, structuredClone(step.values[prop])]),
    );
    const nth = nthOf(now, step);
    if (!old) {
      // A split layer added for one part carries that part's values only.
      if (isSplit(step) && !Object.keys(values).length) continue;
      if (!isSplit(step) && !allowed(syncPartOf(step))) continue;
      changes.push({
        ...kindOfChange(step),
        nth,
        values,
        enabled: step.enabled,
        added: true,
      });
      continue;
    }
    // Hiding a split layer hides every part of it: only when all go.
    const shown =
      old.enabled !== step.enabled && (!isSplit(step) || !chosen)
        ? { enabled: step.enabled }
        : {};
    if (Object.keys(values).length || 'enabled' in shown) {
      changes.push({ ...kindOfChange(step), nth, values, ...shown });
    }
  }
  return changes;
}

/**
 * Changes carried from another photo (`carriedChanges`) made on this one as
 * one edit: each to the same of its own steps of that kind, added under its
 * layers when it has none, taken away when the other's was. Null when
 * nothing changes.
 */
export function carryChanges(
  target: PhotoDocument,
  changes: readonly CarriedChange[],
  sourceName: string,
): Edit | null {
  let steps: Step[] = [...target.steps];
  const ownOf = ({ toolId, masked }: CarriedChange) =>
    steps.filter(
      (step) =>
        !step.groupId && step.toolId === toolId && !!maskOf(step) === !!masked,
    );
  // Taken away first, the last first, so the rest count as the other's do.
  const removed = changes
    .filter((change) => change.removed)
    .sort((a, b) => b.nth - a.nth);
  for (const change of removed) {
    const gone = ownOf(change)[change.nth];
    // A background taken away by hand is that photo's own.
    if (gone && !keepsSelected(gone)) {
      steps = steps.filter((step) => step.id !== gone.id);
    }
  }
  for (const change of changes) {
    if (change.removed) continue;
    const found = ownOf(change)[change.nth];
    if (found) {
      steps = steps.map((step) =>
        step.id === found.id
          ? {
              ...step,
              values: { ...step.values, ...structuredClone(change.values) },
              ...(change.enabled === undefined
                ? {}
                : { enabled: change.enabled }),
            }
          : step,
      );
      continue;
    }
    const tool = getTool(change.toolId);
    if (!tool) continue;
    // Where the photo's own settings end: under its first layer.
    const at = steps.findIndex((step) => step.groupId);
    const index = at < 0 ? steps.length : at;
    steps = [
      ...steps.slice(0, index),
      {
        id: crypto.randomUUID(),
        toolId: change.toolId,
        values: { ...defaultValues(tool), ...structuredClone(change.values) },
        enabled: change.enabled ?? true,
      },
      ...steps.slice(index),
    ];
  }
  if (same(steps, target.steps)) return null;
  return {
    label: `Auto sync from ${sourceName}`,
    steps,
    selection: target.selection,
    result: undefined,
  };
}
