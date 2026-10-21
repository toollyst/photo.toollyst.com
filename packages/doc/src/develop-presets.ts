// Lightroom's develop presets, a person's own: chosen parts of a photo's
// settings (white balance and tone, say) kept by name, to put on any
// photo again, as much as asked (the preset's Amount: 0 leaves the photo
// as it was, 100 is the preset, 200 twice as far). Putting one on is Sync
// Settings from the kept settings, so a part the preset has nothing in is
// reset, as Lightroom does. What is on layers and the export settings are
// the photo's, never in a preset. Its local adjustments (Masking) are
// adaptive, as Lightroom's: a mask that looks (the sky, the subject) is
// found again on each photo it is put on.

import { defaultValues, getLayerSpec } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import {
  SYNC_PARTS,
  type SyncPart,
  syncKey,
  syncPartOf,
  syncSettings,
} from './sync';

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

const ADJUST = 'layer:adjust';

/** The longest a preset's name may be. */
export const MAX_DEVELOP_PRESET_NAME = 60;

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
  const clean = name.trim().slice(0, MAX_DEVELOP_PRESET_NAME);
  const chosen = (parts ?? PRESET_PARTS).filter(isPart);
  if (!clean || !chosen.length) return null;
  const wanted = new Set<SyncPart>(chosen);
  const steps = photo.steps
    // A part's own steps, and Adjust, whose values are split by part.
    .filter((step) => {
      if (step.groupId) return false;
      const part = syncPartOf(step);
      return part ? wanted.has(part) : step.toolId === ADJUST;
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
    name: name.trim().slice(0, MAX_DEVELOP_PRESET_NAME),
    ...(typeof group === 'string' && group.trim()
      ? { group: group.trim() }
      : {}),
    parts: chosen,
    steps: read.map(({ groupId: _g, ...step }) => step),
  };
}

/**
 * The preset's steps taken `amount`% of the way from what `target` has
 * (the n-th step of a kind against its n-th, local adjustments against
 * local ones; a kind it lacks against the defaults): each number between,
 * within its range. A mask and other values as the preset has them.
 */
function scaled(
  target: PhotoDocument,
  steps: readonly Step[],
  amount: number,
): Step[] {
  const seen = new Map<string, number>();
  return steps.map((step) => {
    const kind = syncKey(step);
    const n = seen.get(kind) ?? 0;
    seen.set(kind, n + 1);
    const tool = getTool(step.toolId);
    const spec = getLayerSpec(step.toolId.slice('layer:'.length));
    if (!tool || !spec) return step;
    const ours = target.steps.filter(
      (each) => !each.groupId && syncKey(each) === kind,
    )[n];
    const base = { ...defaultValues(tool), ...ours?.values };
    const values = { ...step.values };
    for (const [key, prop] of Object.entries(spec.props)) {
      const to = step.values[key];
      const from = base[key];
      if (prop.type !== 'number' || typeof to !== 'number') continue;
      // The amount is of the settings, not of where a mask is.
      if (key.startsWith('mask')) continue;
      if (typeof from !== 'number') continue;
      const value = from + ((to - from) * amount) / 100;
      values[key] = Math.min(prop.max, Math.max(prop.min, value));
    }
    return { ...step, values };
  });
}

/**
 * Puts a preset on a photo: its parts set as the preset has them, `amount`%
 * of the way (100: as kept). One undo; null when nothing changes.
 */
export function applyDevelopPreset(
  target: PhotoDocument,
  preset: DevelopPreset,
  amount = 100,
): Edit | null {
  const steps =
    amount === 100
      ? preset.steps
      : scaled(target, preset.steps, Math.max(0, Math.min(200, amount)));
  const made = syncSettings(
    target,
    { ...target, steps, groups: {} },
    preset.parts,
    preset.name,
  );
  return made && { ...made, label: `Preset ${preset.name}` };
}
