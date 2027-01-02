import {
  areaAssets,
  areaLayerIds,
  defaultValues,
  getLayerSpec,
  normalizeArea,
  type Size,
  sameData,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { settleOn } from '../canvas/reframe';
import type { PhotoDocument, Step } from '../document';
import { type Edit, photoFields } from '../edit';
import { copySteps } from '../edits';
import { CUTOUT_TOOL } from '../mask/mask-parts';
import {
  holdsCutout,
  keepsSelected,
  ownKeys,
  sentPhoto,
  sentStep,
} from '../mask/mask-sent';
import { photosRead } from '../photo-refs';
import { isDepthBlur, isUnfocused, withFocusOf } from './depth-focus';
import { ADJUST_TOOL, type DevelopOn } from './develop-values';
import { maskOf } from './own';
import { rawStep } from './raw';
import {
  bothOnAdjust,
  LIGHT_KEYS,
  type LightKey,
  onAdjust,
  onCamera,
} from './sync-light';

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
  calibration: 'profile',
  'brightness-contrast': 'tone',
  hue: 'color',
  'hue-saturation': 'color',
  mixer: 'color',
  'point-color': 'color',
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
  deblur: 'detail',
  denoise: 'detail',
  'noise-reduction': 'detail',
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

/** The part each value a RAW has on its camera's data is synced with. */
const LIGHT_PART: Record<LightKey, SyncPart> = {
  exposure: 'tone',
  temperature: 'white-balance',
  tint: 'white-balance',
};

/** Those of the parts chosen (all of them when null). */
const lightIn = (parts: ReadonlySet<SyncPart> | null) =>
  LIGHT_KEYS.filter((key) => !parts || parts.has(LIGHT_PART[key]));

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

/** What a mask is of, by its first part: the sky, a person, a gradient. */
function maskOfWhat(step: Step, mask: string): string {
  if (mask !== 'area') return mask;
  let shape = normalizeArea(step.values.maskSelection)?.parts[0]?.shape;
  while (shape?.kind === 'area' || shape?.kind === 'moved') {
    shape = shape.area.parts[0]?.shape;
  }
  if (!shape) return mask;
  if (shape.kind === 'people') return `people ${shape.person ?? 'all'}`;
  if (shape.kind === 'named') return `named ${shape.words}`;
  return shape.kind;
}

/**
 * How a step is matched with another photo's: its kind, and for a local
 * adjustment what its mask is of. A sky darkened is matched with a sky
 * darkened, whatever other local ones either photo has.
 */
export function syncKey(step: Step): string {
  const mask = maskOf(step);
  return mask ? `${step.toolId} on ${maskOfWhat(step, mask)}` : step.toolId;
}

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

/** Something of a photo's own that stays with it when its settings go to others. */
export type LeftBehind = {
  /**
   * Why: its mask or cutout is of this photo's own pixels, it is where this
   * photo's faces are, or it takes from another photo.
   */
  why: 'selected' | 'face' | 'photos';
  part: SyncPart;
  stepId: string;
  toolId: string;
};

/**
 * What of a photo doesn't go when `parts` of it (every part when null) are
 * put on others: whoever asks is told, who would take it for copied.
 */
export function leftBehind(
  photo: PhotoDocument,
  parts: readonly SyncPart[] | null = null,
): LeftBehind[] {
  const sent = new Map(sentPhoto(photo).steps.map((step) => [step.id, step]));
  return photo.steps.flatMap((step): LeftBehind[] => {
    const kind = kindOf(step);
    if (step.groupId || !step.enabled || !kind || kind === 'raw') return [];
    const goes = sent.get(step.id);
    if (goes && (syncPartOf(goes) || splitOf(goes))) return [];
    const tool = getTool(step.toolId);
    const fromPhotos =
      (tool && photoFields(tool).length > 0) || photosRead([step]).length > 0;
    const left: LeftBehind = {
      why: fromPhotos ? 'photos' : kind === 'face' ? 'face' : 'selected',
      part: maskOf(step) ? 'masks' : (PART_OF[kind] ?? 'effects'),
      stepId: step.id,
      toolId: step.toolId,
    };
    return !parts || parts.includes(left.part) ? [left] : [];
  });
}

/** The parts a photo has settings in, as `syncSettings` would copy them. */
export function syncPartsOf(photo: PhotoDocument): SyncPart[] {
  const has = new Set<SyncPart>();
  for (const step of onAdjust(sentPhoto(photo)).steps) {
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

/** `copy` with `own`'s values of its own (or none, without `own`): what a blur by depth has in focus is found on each photo. */
function keepingOwn(copy: Step, own: Step | undefined): Step {
  if (own && isUnfocused(copy) && isDepthBlur(own)) {
    return withFocusOf(copy, own);
  }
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

/** Which parts move the picture under the rest. */
const FRAMING: readonly SyncPart[] = ['crop', 'canvas'];

/** What more is known of the photo that gets settings. */
export type SyncOnto = {
  /** What its light is set on: a RAW with nothing on its camera's data yet is told by it alone. */
  on?: DevelopOn;
  /** Its own size: with it, what comes with a crop lies on the crop as it did there. */
  size?: Size;
};

/**
 * The target with the source's settings of the parts chosen, as one edit
 * (one undo). The target's own steps of those parts are replaced in place
 * (one for one, in order), the rest of the source's go in where they stand
 * in the source (after the step its previous one became, or else under its
 * layers), and any the source has none of go. A split layer (Adjust) gets
 * only the chosen part's values. Exposure and white balance go to a RAW's
 * camera data and come from it (`sync-light.ts`). Null when nothing changes.
 */
export function syncSettings(
  target: PhotoDocument,
  from: PhotoDocument,
  parts: readonly SyncPart[],
  sourceName: string,
  { on = { raw: !!rawStep(target), linear: null }, size }: SyncOnto = {},
): Edit | null {
  const chosen = new Set(parts);
  const source = onAdjust(from);
  const framed = parts.filter((part) => FRAMING.includes(part));
  const label = `Sync settings from ${sourceName}`;
  if (size && framed.length && framed.length < chosen.size) {
    // The target's own go with its picture as it is framed anew; then what
    // comes lies where it does on the source's, framed so already.
    const first = syncSettings(target, from, framed, sourceName, { on });
    const next = first ? settleOn(target, first, size) : target;
    const rest = parts.filter((part) => !framed.includes(part));
    const second = syncSettings(next, from, rest, sourceName, { on });
    return second ? { ...second, placed: true } : first;
  }
  const keys = on.raw ? lightIn(chosen) : [];
  const read = keys.length ? onAdjust(target, keys) : target;
  const made = synced(read, source, chosen, sourceName);
  if (!keys.length) return made && { ...made, label };
  // On the camera's data again, whatever part of it came or went.
  const next = onCamera(
    target,
    made
      ? { ...read, steps: made.steps, groups: made.groups ?? read.groups }
      : read,
    keys,
    on,
  );
  return sameData(next.steps, target.steps) &&
    sameData(next.groups, target.groups)
    ? null
    : {
        label,
        steps: next.steps,
        groups: next.groups,
        selection: target.selection,
        result: undefined,
      };
}

/** The same between two photos whose light is on Adjust in both. */
function synced(
  target: PhotoDocument,
  from: PhotoDocument,
  chosen: ReadonlySet<SyncPart>,
  sourceName: string,
): Edit | null {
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
  /** A step of the target's own as it would go to another: what was found for it is what was looked for. */
  const asSent = (step: Step) => sentStep(target, step) ?? step;
  // Each source step the target has now, and the ones it is to get.
  const mapped = new Map<string, string>();
  const added: { from: string; step: Step }[] = [];

  for (const part of SYNC_PARTS) {
    if (!chosen.has(part) || part === 'layers') continue;
    const theirs = source.steps.filter((step) => syncPartOf(step) === part);
    const ours = steps.filter(
      (step) => !step.groupId && syncPartOf(asSent(step)) === part,
    );
    // Step by step, by kind: the n-th of a kind replaces the n-th.
    const byKind = new Map<string, Step[]>();
    for (const step of ours) {
      const key = syncKey(asSent(step));
      byKind.set(key, [...(byKind.get(key) ?? []), step]);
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
    // Hidden there, it does nothing to that photo: so here.
    const shown = theirs?.enabled ? theirs.values : {};
    const values = Object.fromEntries(
      props.map((prop) => [prop, shown[prop] ?? defaults[prop]]),
    );
    if (ours) {
      if (theirs) mapped.set(theirs.id, ours.id);
      steps = steps.map((step) =>
        step.id === ours.id
          ? { ...step, values: { ...step.values, ...values } }
          : step,
      );
    } else if (theirs?.enabled) {
      added.push({
        from: theirs.id,
        step: {
          id: crypto.randomUUID(),
          toolId,
          values: { ...defaults, ...values },
          enabled: true,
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

/**
 * Every step of one photo in place of what another had (`copySteps`), its
 * exposure and white balance set where that one has them.
 */
export function copyAll(
  target: PhotoDocument,
  from: PhotoDocument,
  sourceName: string,
  on: DevelopOn = { raw: !!rawStep(target), linear: null },
): Edit {
  const read = on.raw ? onAdjust(target) : target;
  const made = copySteps(onAdjust(from), sourceName, read);
  if (!on.raw) return made;
  const next = onCamera(
    target,
    { ...read, steps: made.steps, groups: made.groups ?? {} },
    LIGHT_KEYS,
    on,
  );
  return { ...made, steps: next.steps, groups: next.groups };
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
 * Auto Sync's setting: changes to `from` (null: to any of them) go to `to`
 * (every other open photo when left out), of the parts given (every part but
 * layers when left out).
 */
export type AutoSync = {
  from: string | null;
  to?: string[];
  parts?: SyncPart[];
};

/** A change Auto Sync carries: to the `nth` of the photo's own steps of a kind. */
export type CarriedChange = {
  toolId: string;
  /** Of a local adjustment, what it is matched by (`syncKey`). */
  masked?: string;
  /** Which of the photo's own steps matched so, 0 the first. */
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

/** A carried change's kind, and which local adjustments it is of. */
const kindOfChange = (step: Step) => ({
  toolId: step.toolId,
  ...(maskOf(step) ? { masked: syncKey(step) } : {}),
});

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
  // As they go to another photo: what was only found anew there didn't
  // change, and a RAW's light is as any photo's.
  const [was0, now0] = bothOnAdjust(from, to);
  const [before, after] = [sentPhoto(was0), sentPhoto(now0)];
  const chosen = parts ? new Set(parts) : null;
  const allowed = (part: SyncPart | null) =>
    part !== null && part !== 'layers' && (!chosen || chosen.has(part));
  const was = carriedSteps(before);
  const now = carriedSteps(after);
  const changes: CarriedChange[] = [];

  /** One there before and after, that goes to others only in one of them (a cutout, a mask given this photo's own selection): it neither came nor went. */
  const isStill = ({ id }: Step) =>
    was0.steps.some((each) => each.id === id) &&
    now0.steps.some((each) => each.id === id);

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
        ? was0.steps.find((each) => each.id === step.id)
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
  on: DevelopOn = { raw: !!rawStep(target), linear: null },
): Edit | null {
  const keys = on.raw
    ? LIGHT_KEYS.filter((key) =>
        changes.some(
          ({ toolId, masked, values, removed }) =>
            toolId === ADJUST_TOOL && !masked && (removed || key in values),
        ),
      )
    : [];
  const read = keys.length ? onAdjust(target, keys) : target;
  let steps: Step[] = [...read.steps];
  // Its local adjustments that stay with it are none of those matched.
  const ownOf = ({ toolId, masked }: CarriedChange) =>
    steps.filter((step) => {
      if (step.groupId || step.toolId !== toolId) return false;
      if (!masked) return !maskOf(step);
      const sent = sentStep(read, step);
      return !!sent && syncPartOf(sent) !== null && syncKey(sent) === masked;
    });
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
    // A local adjustment this photo has none like isn't made of a value of it.
    if (!tool || (change.masked && !change.added)) continue;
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
  if (keys.length) steps = onCamera(target, { ...read, steps }, keys, on).steps;
  if (same(steps, target.steps)) return null;
  return {
    label: `Auto sync from ${sourceName}`,
    steps,
    selection: target.selection,
    result: undefined,
  };
}
