import {
  DEFAULT_EXPORT,
  EXPORT_PRESETS,
  type ExportPreset,
  type ExportSettings,
  normalizeExportSettings,
} from '@photo/doc';

import { settings } from '../../../shared/platform';

/*
 * Export presets, as Lightroom's: the ones the app comes with, then the
 * person's own, kept on this device by name; and the settings of the last
 * export, for Export with Previous. A device that keeps nothing still has
 * the built-in ones.
 */

const PRESETS = 'toollyst:export-presets';
const LAST = 'toollyst:export-last';

/** The longest a preset's name may be. */
export const MAX_PRESET_NAME = 60;

function ownPresets(): ExportPreset[] {
  try {
    const kept = JSON.parse(settings().get(PRESETS) ?? '[]') as unknown;
    if (!Array.isArray(kept)) return [];
    return kept.flatMap((entry) =>
      entry && typeof entry.name === 'string' && entry.name.trim()
        ? [
            {
              name: entry.name.trim().slice(0, MAX_PRESET_NAME),
              settings: normalizeExportSettings(entry.settings),
            },
          ]
        : [],
    );
  } catch {
    return [];
  }
}

/** Every preset: the built-in ones (`builtIn`), then the person's, by name. */
export function exportPresets(): (ExportPreset & { builtIn: boolean })[] {
  return [
    ...EXPORT_PRESETS.map((preset) => ({ ...preset, builtIn: true })),
    ...ownPresets().map((preset) => ({ ...preset, builtIn: false })),
  ];
}

/** The preset with this name (ignoring case); null when there is none. */
export function exportPreset(name: string): ExportPreset | null {
  const key = name.trim().toLowerCase();
  return (
    exportPresets().find((preset) => preset.name.toLowerCase() === key) ?? null
  );
}

/**
 * Keeps settings as a preset of the person's, in place of one of theirs
 * with the same name. False when the name is a built-in one's or empty,
 * or the device keeps nothing.
 */
export function saveExportPreset(name: string, value: ExportSettings): boolean {
  const clean = name.trim().slice(0, MAX_PRESET_NAME);
  const key = clean.toLowerCase();
  if (
    !clean ||
    EXPORT_PRESETS.some((preset) => preset.name.toLowerCase() === key)
  ) {
    return false;
  }
  const kept = ownPresets().filter(
    (preset) => preset.name.toLowerCase() !== key,
  );
  try {
    settings().set(
      PRESETS,
      JSON.stringify([...kept, { name: clean, settings: value }]),
    );
    return true;
  } catch {
    return false;
  }
}

/** Forgets a preset of the person's; false when there is none by that name. */
export function removeExportPreset(name: string): boolean {
  const key = name.trim().toLowerCase();
  const kept = ownPresets();
  const left = kept.filter((preset) => preset.name.toLowerCase() !== key);
  if (left.length === kept.length) return false;
  try {
    settings().set(PRESETS, JSON.stringify(left));
    return true;
  } catch {
    return false;
  }
}

/** The settings of the last export on this device, or the defaults. */
export function lastExportSettings(): ExportSettings {
  try {
    const kept = settings().get(LAST);
    return kept ? normalizeExportSettings(JSON.parse(kept)) : DEFAULT_EXPORT;
  } catch {
    return DEFAULT_EXPORT;
  }
}

/** Remembers settings as the last export's. */
export function rememberExportSettings(value: ExportSettings) {
  try {
    settings().set(LAST, JSON.stringify(value));
  } catch {
    // A device that keeps nothing exports with the defaults next time.
  }
}
