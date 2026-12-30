import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * The photo's values a person uses most, starred, together over the others
 * in the order they were. Kept on this device, for every photo: no part of
 * one, nor an edit.
 */

const KEY = 'toollyst:favorite-values';

function kept(): string[] {
  try {
    const read = JSON.parse(settings().get(KEY) ?? '[]') as unknown;
    return Array.isArray(read)
      ? read.filter((id) => typeof id === 'string')
      : [];
  } catch {
    // Storage refused, or what it has can't be read: as it starts.
    return [];
  }
}

export const useFavorites = create<{
  /** The values, by their ids (`features/develop/lib/favorites.ts`). */
  ids: readonly string[];
  /** Stars are beside the values, to be pressed. */
  picking: boolean;
}>(() => ({
  ids: typeof window === 'undefined' ? [] : kept(),
  picking: false,
}));

/** Stars a value, or takes its star away. */
export function toggleFavorite(id: string) {
  const { ids } = useFavorites.getState();
  const next = ids.includes(id)
    ? ids.filter((each) => each !== id)
    : [...ids, id];
  useFavorites.setState({ ids: next });
  try {
    settings().set(KEY, JSON.stringify(next));
  } catch {
    // The device refuses to remember: it lasts until the page goes.
  }
}

/** Shows the stars, or puts them away. */
export const pickFavorites = (picking: boolean) =>
  useFavorites.setState({ picking });
