import {
  applyDevelopPreset,
  type DevelopPreset,
  developPresetOf,
  readDevelopPreset,
  type SyncPart,
} from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { settings } from '../../../shared/platform';
import { editWorks } from './settings';

/*
 * Lightroom's develop presets, the person's own: chosen parts of a photo's
 * settings kept on this device by name, put on photos open or kept in
 * Recent (those at once, without opening them: no undo). No screen offers
 * them yet.
 */

const PRESETS = 'toollyst:develop-presets';

/** The presets kept on this device, in the order they were made. */
export function developPresets(): DevelopPreset[] {
  try {
    const kept = JSON.parse(settings().get(PRESETS) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.flatMap((entry) => readDevelopPreset(entry) ?? []);
  } catch {
    return [];
  }
}

/** The preset with this name (ignoring case); null when there is none. */
export function developPreset(name: string): DevelopPreset | null {
  const key = name.trim().toLowerCase();
  return (
    developPresets().find((preset) => preset.name.toLowerCase() === key) ?? null
  );
}

/**
 * Keeps presets as given, in place of what was kept; false when the device
 * keeps nothing.
 */
export function keepDevelopPresets(presets: readonly DevelopPreset[]): boolean {
  try {
    settings().set(PRESETS, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps an open photo's settings of `parts` (every part it has when left
 * out) as a preset by `name`, in place of one by that name. The preset;
 * null without a photo, a name or a part, or when the device keeps nothing.
 */
export function saveDevelopPreset(
  photoId: string,
  input: { name: string; parts?: SyncPart[]; group?: string },
): DevelopPreset | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const preset = photo ? developPresetOf(photo, input) : null;
  if (!preset) return null;
  const key = preset.name.toLowerCase();
  const kept = developPresets().filter(
    (each) => each.name.toLowerCase() !== key,
  );
  return keepDevelopPresets([...kept, preset]) ? preset : null;
}

/** Forgets a preset; false when there is none by that name. */
export function removeDevelopPreset(name: string): boolean {
  const key = name.trim().toLowerCase();
  const kept = developPresets();
  const left = kept.filter((preset) => preset.name.toLowerCase() !== key);
  return left.length < kept.length && keepDevelopPresets(left);
}

/**
 * Puts a preset (or the one kept by that name) on photos (open ones, each
 * one undo) and works in Recent (at once), `amount`% of the way. Which
 * changed, and the ids that are neither.
 */
export async function applyPresetTo(
  presetOrName: DevelopPreset | string,
  ids: readonly string[],
  amount = 100,
): Promise<{ changed: string[]; missing: string[] }> {
  const preset =
    typeof presetOrName === 'string'
      ? developPreset(presetOrName)
      : presetOrName;
  if (!preset) throw new Error(`There is no preset named "${presetOrName}".`);
  const { results, missing } = await editWorks(ids, (document) =>
    applyDevelopPreset(document, preset, amount),
  );
  return { changed: Object.keys(results), missing };
}
