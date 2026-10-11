import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import { create } from 'zustand';

// Settings: one dialog, its sections listed on the left and the picked one
// on the right. The editor has its own sections (On this device, Your work,
// Keys, About, and General where the host has more than one language); a
// panel adds its own in its definition (`settings`), and the keys it uses
// (`keys`) are listed under Keys. Opening it is the shell's; anything can ask.

/** One section of Settings: its name in the list and what shows beside it. */
export type SettingsSection = {
  id: string;
  /** Its name, in English (`msg('On this device')`). */
  title: string;
  icon: LucideIcon;
  /** The color of the tile behind its icon (a background class). */
  tint: string;
  /**
   * Its place in the list, low first. The editor's: General 0, On this
   * device 20, Your work 30, Keys 40, About 90.
   */
  order: number;
  /** Beside its name: how many AIs are on, a download's progress. */
  Badge?: ComponentType;
  /** What the section shows; Settings gives it its title and Close. */
  Pane: ComponentType;
};

/** A row of Settings › Keys: what a key does and the key, as shown. */
export type KeyRow = { what: string; key: string };

/** Keys of one kind (Tools, View, Layers …), in English names. */
export type KeyGroup = { name: string; keys: KeyRow[] };

type SettingsState = {
  open: boolean;
  /** The section shown; the first one when null or not there. */
  section: string | null;
};

export const useSettings = create<SettingsState>()(() => ({
  open: false,
  section: null,
}));

/** Opens Settings, at `section` when given (where it was last otherwise). */
export function openSettings(section?: string) {
  useSettings.setState((state) => ({
    open: true,
    section: section ?? state.section,
  }));
}

export function closeSettings() {
  useSettings.setState({ open: false });
}

/** Shows a section while Settings is open. */
export function showSettingsSection(section: string) {
  useSettings.setState({ section });
}
