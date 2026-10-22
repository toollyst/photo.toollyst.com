import {
  type InfoChange,
  type MetadataPreset,
  presetChange,
  readMetadataPreset,
  withMetadataPreset,
  withoutMetadataPreset,
} from '@photo/doc';

import { settings } from '../../../shared/platform';
import { changePhotoInfo } from './library';

/*
 * Lightroom's metadata presets, the person's own: what is often said about
 * photos (creator, copyright, keywords …) kept on this device by name and
 * said of photos open or in Recent at once (not an edit: no undo), or as
 * they are imported. No screen offers them yet.
 */

const PRESETS = 'toollyst:metadata-presets';

/** The presets kept on this device, in the order they were made. */
export function metadataPresets(): MetadataPreset[] {
  try {
    const kept = JSON.parse(settings().get(PRESETS) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.flatMap((entry) => readMetadataPreset(entry) ?? []);
  } catch {
    return [];
  }
}

/** The preset with this name (ignoring case); null when there is none. */
export function metadataPreset(name: string): MetadataPreset | null {
  const key = name.trim().toLowerCase();
  return (
    metadataPresets().find((preset) => preset.name.toLowerCase() === key) ??
    null
  );
}

/**
 * Keeps presets as given, in place of what was kept; false when the device
 * keeps nothing.
 */
export function keepMetadataPresets(
  presets: readonly MetadataPreset[],
): boolean {
  try {
    settings().set(PRESETS, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps what `change` says as a preset by `name`, in place of one by that
 * name. The preset; null without a name or anything said, or when the
 * device keeps nothing.
 */
export function saveMetadataPreset(
  name: string,
  change: InfoChange,
): MetadataPreset | null {
  const preset = readMetadataPreset({ name, change: presetChange(change) });
  if (!preset) return null;
  return keepMetadataPresets(withMetadataPreset(metadataPresets(), preset))
    ? preset
    : null;
}

/** Takes a preset away; false when there is none by that name. */
export function removeMetadataPreset(name: string): boolean {
  const left = withoutMetadataPreset(metadataPresets(), name);
  return left ? keepMetadataPresets(left) : false;
}

/**
 * Says a preset of photos (open or kept): its keywords added, its texts,
 * stars and label set. The ids changed and those that are no photo; null
 * when there is no preset by that name.
 */
export async function applyMetadataPreset(
  name: string,
  ids: readonly string[],
): Promise<{ changed: string[]; missing: string[] } | null> {
  const preset = metadataPreset(name);
  return preset ? changePhotoInfo(ids, preset.change) : null;
}
