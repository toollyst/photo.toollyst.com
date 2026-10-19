import { defaultValues, getLayerSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import { type Edit, photoFields } from './edit';
import { copySteps } from './edits';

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
  'presence',
  'color',
  'detail',
  'lens',
  'effects',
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
  presence: 'Presence',
  color: 'Color',
  detail: 'Detail',
  lens: 'Lens corrections',
  effects: 'Effects',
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
  dodge: 'retouch',
  liquify: 'retouch',
  crop: 'crop',
  'perspective-crop': 'crop',
  transform: 'crop',
};

/**
 * Settings found on this photo only, never copied: a face's points are where
 * this photo's face is.
 */
const OWN = new Set(['face']);

const kindOf = (step: Step) =>
  step.toolId.startsWith('layer:') ? step.toolId.slice(6) : null;

/** The part a step of the photo's own is synced with; null when it never is. */
export function syncPartOf(step: Step): SyncPart | null {
  if (step.groupId) return 'layers';
  const kind = kindOf(step);
  if (!kind || OWN.has(kind) || SPLIT[kind]) return null;
  const tool = getTool(step.toolId);
  // Steps that bring in other photos (a collage, a PDF's pages) stay.
  if (!tool || photoFields(tool).length) return null;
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
  for (const step of photo.steps) {
    const part = syncPartOf(step);
    if (part) has.add(part);
    const split = !step.groupId && SPLIT[kindOf(step) ?? ''];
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

const copyOf = (step: Step): Step => ({
  ...structuredClone(step),
  id: crypto.randomUUID(),
});

/**
 * The target with the source's settings of the parts chosen, as one edit
 * (one undo). The target's own steps of those parts are replaced in place
 * (one for one, in order), the rest of the source's go where its own
 * settings end (under its layers), and any the source has none of go. A
 * split layer (Adjust) gets only the chosen part's values. Null when
 * nothing changes.
 */
export function syncSettings(
  target: PhotoDocument,
  source: PhotoDocument,
  parts: readonly SyncPart[],
  sourceName: string,
): Edit | null {
  const chosen = new Set(parts);
  if (!chosen.size) return null;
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

  for (const part of SYNC_PARTS) {
    if (!chosen.has(part) || part === 'layers') continue;
    const theirs = source.steps.filter((step) => syncPartOf(step) === part);
    const ours = steps.filter(
      (step) => !step.groupId && syncPartOf(step) === part,
    );
    // Step by step, by kind: the n-th of a kind replaces the n-th.
    const byKind = new Map<string, Step[]>();
    for (const step of ours) {
      byKind.set(step.toolId, [...(byKind.get(step.toolId) ?? []), step]);
    }
    const added: Step[] = [];
    const replaced = new Set<string>();
    for (const step of theirs) {
      const same = byKind.get(step.toolId)?.shift();
      const copy = copyOf(step);
      if (same) {
        replaced.add(same.id);
        steps = steps.map((each) =>
          each.id === same.id
            ? { ...copy, id: same.id, ...(same.locked ? { locked: true } : {}) }
            : each,
        );
      } else {
        added.push(copy);
      }
    }
    const gone = new Set(
      ours.filter((step) => !replaced.has(step.id)).map((step) => step.id),
    );
    steps = steps.filter((step) => !gone.has(step.id));
    const at = end();
    steps = [...steps.slice(0, at), ...added, ...steps.slice(at)];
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
      (step) => step.toolId === toolId && !step.groupId,
    );
    const ours = steps.find((step) => step.toolId === toolId && !step.groupId);
    const values = Object.fromEntries(
      props.map((prop) => [prop, theirs?.values[prop] ?? defaults[prop]]),
    );
    if (ours) {
      steps = steps.map((step) =>
        step.id === ours.id
          ? { ...step, values: { ...step.values, ...values } }
          : step,
      );
    } else if (theirs) {
      const at = end();
      steps = [
        ...steps.slice(0, at),
        {
          id: crypto.randomUUID(),
          toolId,
          values: { ...defaults, ...values },
          enabled: theirs.enabled,
        },
        ...steps.slice(at),
      ];
    }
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
