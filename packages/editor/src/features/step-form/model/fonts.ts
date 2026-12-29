import { create } from 'zustand';

import { settings } from '../../../shared/platform';

/*
 * The fonts a hand used last and those starred, kept on the device by the
 * value a text has: they outlive the photo, the window and an update.
 */

const RECENT = 'toollyst:fonts-recent';
const STARRED = 'toollyst:fonts-starred';
const MOST_RECENT = 8;

type Kept = { recent: readonly string[]; starred: readonly string[] };

export const useKeptFonts = create<Kept>(() => ({ recent: [], starred: [] }));

const read = (key: string): string[] => {
  try {
    const kept: unknown = JSON.parse(settings().get(key) ?? '[]');
    return Array.isArray(kept)
      ? kept.filter((each) => typeof each === 'string')
      : [];
  } catch {
    return [];
  }
};

const write = (key: string, values: readonly string[]) => {
  try {
    settings().set(key, JSON.stringify(values));
  } catch {
    // Kept for this visit only.
  }
};

/** Read anew each time the fonts open: another window may have changed them. */
export const readKeptFonts = () =>
  useKeptFonts.setState({ recent: read(RECENT), starred: read(STARRED) });

/** A font was used: first of the last ones. One a photo holds is of that photo alone. */
export function noteFont(value: string) {
  if (value.startsWith('a:')) return;
  const recent = [value, ...read(RECENT).filter((each) => each !== value)];
  recent.length = Math.min(recent.length, MOST_RECENT);
  write(RECENT, recent);
  useKeptFonts.setState({ recent });
}

export function starFont(value: string, on: boolean) {
  const others = read(STARRED).filter((each) => each !== value);
  const starred = on ? [value, ...others] : others;
  write(STARRED, starred);
  useKeptFonts.setState({ starred });
}
