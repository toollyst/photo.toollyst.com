import type { PresetStep } from '@photo/engine';
import { create } from 'zustand';
import { settings } from '../../../shared/platform';

/*
 * Presets the user saved from their own steps. They live in this browser only
 * (localStorage), read after mount so the static HTML never depends on them.
 */

export type UserPreset = {
  id: string;
  name: string;
  steps: PresetStep[];
  createdAt: number;
};

const KEY = 'toollyst:presets';

type PresetState = {
  userPresets: UserPreset[];
  /** Name dialog for saving the given steps; `null` when closed. */
  saving: PresetStep[] | null;
  /** Name dialog for renaming a saved preset; `null` when closed. */
  renaming: UserPreset | null;
  load: () => void;
  save: (name: string, steps: PresetStep[]) => UserPreset;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  openSave: (steps: PresetStep[]) => void;
  openRename: (preset: UserPreset) => void;
  closeSave: () => void;
};

function write(presets: UserPreset[]) {
  try {
    settings().set(KEY, JSON.stringify(presets));
  } catch {
    // Storage full or blocked: the presets still work until the page closes.
  }
}

function read(): UserPreset[] {
  try {
    const parsed = JSON.parse(settings().get(KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is UserPreset =>
            typeof item?.id === 'string' &&
            typeof item?.name === 'string' &&
            Array.isArray(item?.steps),
        )
      : [];
  } catch {
    return [];
  }
}

export const usePresetStore = create<PresetState>()((set, get) => {
  const commit = (userPresets: UserPreset[]) => {
    write(userPresets);
    set({ userPresets });
  };
  return {
    userPresets: [],
    saving: null,
    renaming: null,
    load: () => set({ userPresets: read() }),
    save: (name, steps) => {
      const preset: UserPreset = {
        id: crypto.randomUUID(),
        name,
        steps: structuredClone(steps),
        createdAt: Date.now(),
      };
      commit([...get().userPresets, preset]);
      return preset;
    },
    rename: (id, name) =>
      commit(
        get().userPresets.map((preset) =>
          preset.id === id ? { ...preset, name } : preset,
        ),
      ),
    remove: (id) =>
      commit(get().userPresets.filter((preset) => preset.id !== id)),
    openSave: (steps) => set({ saving: steps, renaming: null }),
    openRename: (preset) => set({ renaming: preset, saving: null }),
    closeSave: () => set({ saving: null, renaming: null }),
  };
});
