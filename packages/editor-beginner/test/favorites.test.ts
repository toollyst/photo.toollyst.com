import { beforeEach, describe, expect, it } from 'vitest';

import {
  canStar,
  favoriteId,
  favoritesOf,
} from '../src/features/develop/lib/favorites';
import { allRows, developGroups } from '../src/features/develop/lib/groups';
import { toggleFavorite, useFavorites } from '../src/shared/model/favorites';

const rowOf = (key: string, raw: boolean) => {
  const row = allRows(raw).find((each) => each.key === key);
  if (!row) throw new Error(key);
  return row;
};

describe('the values a person starred', () => {
  beforeEach(() => useFavorites.setState({ ids: [], picking: false }));

  it('are one group, in the order they were starred, and gone with their stars', () => {
    const [exposure, clarity] = ['exposure', 'clarity'].map((key) =>
      favoriteId(rowOf(key, false)),
    );
    expect(favoritesOf(useFavorites.getState().ids, false)).toBeNull();
    toggleFavorite(clarity);
    toggleFavorite(exposure);
    const { ids } = useFavorites.getState();
    const group = favoritesOf(ids, false);
    expect(group?.rows.map(({ key }) => key)).toEqual(['clarity', 'exposure']);
    // The same group each time it is asked for: a drag draws no other.
    expect(favoritesOf(ids, false)).toBe(group);
    toggleFavorite(clarity);
    toggleFavorite(exposure);
    expect(favoritesOf(useFavorites.getState().ids, false)).toBeNull();
  });

  it('are the same on a RAW, where another layer has them', () => {
    const [plain, raw] = [rowOf('exposure', false), rowOf('exposure', true)];
    expect(plain.toolId).not.toBe(raw.toolId);
    expect(favoriteId(plain)).toBe(favoriteId(raw));
    const ids = [favoriteId(plain)];
    expect(favoritesOf(ids, true)?.rows[0].toolId).toBe(raw.toolId);
  });

  it('have each an id of its own, and one no photo has is left out', () => {
    for (const raw of [false, true]) {
      const all = developGroups(raw)
        .flatMap(({ rows }) => rows)
        .filter((row) => canStar(row, raw))
        .map(favoriteId);
      expect(new Set(all).size).toBe(all.length);
      expect(all.length).toBeGreaterThan(20);
      expect(favoritesOf(['adjust.nothing'], raw)).toBeNull();
    }
  });
});
