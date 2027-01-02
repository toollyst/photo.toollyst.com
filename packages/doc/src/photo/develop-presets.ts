// Lightroom's develop presets, a person's own: chosen parts of a photo's
// settings (white balance and tone, say) kept by name, to put on any
// photo again, as much as asked (the preset's Amount: 0 leaves the photo
// as it was, 100 is the preset, 200 twice as far). Putting one on is Sync
// Settings from the kept settings, so a part the preset has nothing in is
// reset, as Lightroom does. What is on layers and the export settings are
// the photo's, never in a preset. Its local adjustments (Masking) are
// adaptive, as Lightroom's: a mask that looks (the sky, the subject) is
// found again on each photo it is put on; one of the photo's own pixels or
// layers stays with that photo (`syncPartOf`). The files its settings name
// (a LUT's table) are kept with it and come along when it is put on, so a
// preset is whole without the photo it was made from.

import { defaultValues, getLayerSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { sentPhoto } from '../mask/mask-sent';
import { stepAssets } from '../retouch/bake';
import {
  SYNC_PARTS,
  type SyncOnto,
  type SyncPart,
  syncKey,
  syncPartOf,
  syncSettings,
} from './sync';
import { onAdjust } from './sync-light';

/** The parts a preset can hold, as Sync lists them. */
export const PRESET_PARTS = SYNC_PARTS.filter(
  (part) => part !== 'layers' && part !== 'output',
);

export type DevelopPreset = {
  name: string;
  /** Its group in a list of presets, if any. */
  group?: string;
  /** The parts it sets; the rest of a photo stays as it is. */
  parts: SyncPart[];
  /** The photo's own settings it was made from. */
  steps: Step[];
};

/**
 * A preset as a device keeps it: the preset, and the files its settings
 * name (a LUT's table) by asset id, the bytes the photo had.
 */
export type KeptDevelopPreset = {
  preset: DevelopPreset;
  assets: Record<string, Blob>;
};

/** A preset in short, as a list of them shows it. */
export type DevelopPresetEntry = Omit<DevelopPreset, 'steps'>;

/** The assets a preset's settings name: the files kept with it. */
export const developPresetAssets = (preset: Pick<DevelopPreset, 'steps'>) =>
  stepAssets(preset.steps);

const ADJUST = 'layer:adjust';

const isPart = (part: unknown): part is SyncPart =>
  (PRESET_PARTS as readonly unknown[]).includes(part);

/**
 * A preset of `photo`'s settings of `parts` (every part it has settings in
 * when left out), by `name`. Null without a name or a part.
 */
export function developPresetOf(
  photo: PhotoDocument,
  {
    name,
    parts,
    group,
  }: { name: string; parts?: readonly SyncPart[]; group?: string },
): DevelopPreset | null {
  const clean = name.trim();
  const chosen = (parts ?? PRESET_PARTS).filter(isPart);
  if (!clean || !chosen.length) return null;
  const wanted = new Set<SyncPart>(chosen);
  // A RAW's exposure and white balance as any photo's: they go to both.
  const { steps: sent } = sentPhoto(onAdjust(photo));
  const steps = sent
    // A part's own steps, and Adjust, whose values are split by part (a
    // masked one is a local adjustment: Masking, or the photo's own).
    .filter((step) => {
      if (step.groupId) return false;
      const part = syncPartOf(step);
      if (part) return wanted.has(part);
      const mask = step.values.mask;
      return step.toolId === ADJUST && (mask === undefined || mask === 'none');
    })
    .map((step) => structuredClone(step));
  return {
    name: clean,
    ...(group?.trim() ? { group: group.trim() } : {}),
    parts: PRESET_PARTS.filter((part) => wanted.has(part)),
    steps,
  };
}

/** A preset as kept, or null when it does not read. */
export function readDevelopPreset(kept: unknown): DevelopPreset | null {
  if (typeof kept !== 'object' || kept === null) return null;
  const { name, group, parts, steps } = kept as Record<string, unknown>;
  if (typeof name !== 'string' || !name.trim()) return null;
  if (!Array.isArray(parts) || !Array.isArray(steps)) return null;
  const read = steps.filter(
    (step): step is Step =>
      typeof step === 'object' &&
      step !== null &&
      typeof step.id === 'string' &&
      typeof step.toolId === 'string' &&
      typeof step.values === 'object' &&
      step.values !== null &&
      !!getTool(step.toolId),
  );
  const chosen = PRESET_PARTS.filter((part) => parts.includes(part));
  if (!chosen.length) return null;
  return {
    name: name.trim(),
    ...(typeof group === 'string' && group.trim()
      ? { group: group.trim() }
      : {}),
    parts: chosen,
    steps: read.map(({ groupId: _g, ...step }) => step),
  };
}

/** Kinds that change nothing as they start: how far a photo goes to one is in their values. Any other is on at once, and goes by its opacity. */
const FROM_NOTHING: ReadonlySet<string> = new Set([
  'adjust',
  'tone',
  'presence',
  'calibration',
  'balance',
  'levels',
  'hue',
  'hue-saturation',
  'brightness-contrast',
  'mixer',
  'color-grading',
  'color-balance',
  'selective-color',
  'sharpen',
  'lens-correction',
]);
/** Kinds whose look is in no number: a photo's own is no way between. */
const WHOLE_LOOKS: ReadonlySet<string> = new Set([
  'curve',
  'lut',
  'gradient-map',
  'filter',
]);

/**
 * Steps taken `amount`% of the way from what `target` has (the n-th step of
 * a kind against its n-th, local adjustments against those of the same
 * thing; a kind it lacks against the defaults): each number between, within
 * its range. What is no number between (a LUT, a curve), and a kind it lacks
 * that is on at once (a vignette), comes in by its opacity. A mask, what is
 * on layers and other values are as they were.
 */
function scaled(
  target: PhotoDocument,
  steps: readonly Step[],
  amount: number,
): Step[] {
  const seen = new Map<string, number>();
  return steps.map((step) => {
    if (step.groupId) return step;
    const key = syncKey(step);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const tool = getTool(step.toolId);
    const kind = step.toolId.slice('layer:'.length);
    const spec = getLayerSpec(kind);
    if (!tool || !spec) return step;
    const ours = target.steps.filter(
      (each) => !each.groupId && syncKey(each) === key,
    )[n];
    const values = { ...step.values };
    const opacity = spec.role === 'pixel' && Number(values.opacity ?? 100);
    if (
      amount < 100 &&
      opacity !== false &&
      (WHOLE_LOOKS.has(kind) || (!ours && !FROM_NOTHING.has(kind)))
    ) {
      return {
        ...step,
        values: { ...values, opacity: Math.round((opacity * amount) / 100) },
      };
    }
    const base = { ...defaultValues(tool), ...ours?.values };
    for (const [name, prop] of Object.entries(spec.props)) {
      const to = step.values[name];
      const from = base[name];
      if (prop.type !== 'number' || typeof to !== 'number') continue;
      // The amount is of the settings, not of where a mask is.
      if (name.startsWith('mask')) continue;
      if (typeof from !== 'number') continue;
      const value = from + ((to - from) * amount) / 100;
      values[name] = Math.min(prop.max, Math.max(prop.min, value));
    }
    return { ...step, values };
  });
}

/** How one photo's settings are put on another. */
export type PutOn = SyncOnto & {
  /** %: 0 leaves the photo as it was, 100 is as the other has them, 200 twice as far. */
  amount?: number;
};

/**
 * The settings of `parts` one photo (or a preset) has put on another, as
 * much as asked: one edit, one undo; null when nothing changes.
 */
export function putSettings(
  target: PhotoDocument,
  from: PhotoDocument,
  parts: readonly SyncPart[],
  name: string,
  { amount = 100, ...onto }: PutOn = {},
): Edit | null {
  const much = Math.max(0, Math.min(200, amount));
  if (!much) return null;
  const read = onAdjust(from);
  return syncSettings(
    target,
    much === 100
      ? read
      : { ...read, steps: scaled(onAdjust(target), read.steps, much) },
    parts,
    name,
    onto,
  );
}

/**
 * Puts a preset on a photo: its parts set as the preset has them, `amount`%
 * of the way (100: as kept). The files its settings name (`assets`, as
 * kept with it) come along as the edit's assets, under the ids they have
 * (an asset's id always means the same file). One undo; null when nothing
 * changes.
 */
export function applyDevelopPreset(
  target: PhotoDocument,
  preset: DevelopPreset,
  amount = 100,
  assets: Readonly<Record<string, Blob>> = {},
  onto: SyncOnto = {},
): Edit | null {
  const made = putSettings(
    target,
    { ...target, steps: preset.steps, groups: {} },
    preset.parts,
    preset.name,
    { amount, ...onto },
  );
  if (!made) return null;
  const files = Object.fromEntries(
    stepAssets(made.steps).flatMap((id) => {
      const blob = assets[id];
      return blob ? [[id, blob]] : [];
    }),
  );
  return {
    ...made,
    label: `Preset ${preset.name}`,
    ...(Object.keys(files).length ? { assets: files } : {}),
  };
}
