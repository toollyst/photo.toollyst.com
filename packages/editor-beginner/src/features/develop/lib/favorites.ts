import { RAW_TOOL } from '@photo/doc';
import { msg } from '@photo/editor';

import { PHOTO_LAYERS } from '../../../shared/lib/photo-layers';
import {
  type DevelopGroup,
  type DevelopRow,
  developGroups,
  rowsOf,
} from './groups';

/** The group of the values that were starred. */
export const FAVORITES = 'favorites';

/** A value by name: a RAW's exposure is the one any other photo has, though another layer has it. */
export const favoriteId = ({ toolId, key }: DevelopRow) =>
  `${(toolId === RAW_TOOL ? PHOTO_LAYERS.adjust : toolId).slice('layer:'.length)}.${key}`;

/** Every value that can be starred: one with a row of its own that is there without a switch. */
const canBe = new WeakMap<readonly DevelopGroup[], Map<string, DevelopRow>>();
function starrable(groups: readonly DevelopGroup[]): Map<string, DevelopRow> {
  let rows = canBe.get(groups);
  if (!rows) {
    rows = new Map(
      groups
        .filter(({ Own, Many }) => !Own && !Many)
        .flatMap((group) => {
          const led = new Set(group.kept);
          return rowsOf(group).filter((row) => !led.has(row) && !row.switched);
        })
        .map((row) => [favoriteId(row), row]),
    );
    canBe.set(groups, rows);
  }
  return rows;
}

/** Whether a value of the panel can be starred. */
export const canStar = (row: DevelopRow, raw: boolean): boolean =>
  starrable(developGroups(raw)).get(favoriteId(row)) === row;

const made = new WeakMap<
  readonly string[],
  Map<boolean, DevelopGroup | null>
>();

/** The starred values as a group of the panel, each by its whole name; null when there are none. */
export function favoritesOf(
  ids: readonly string[],
  raw: boolean,
): DevelopGroup | null {
  const known = made.get(ids) ?? new Map<boolean, DevelopGroup | null>();
  made.set(ids, known);
  let group = known.get(raw);
  if (group === undefined) {
    const all = starrable(developGroups(raw));
    const rows = ids.flatMap((id): DevelopRow[] => {
      const row = all.get(id);
      return row
        ? [{ ...row, short: undefined, more: undefined, twice: true }]
        : [];
    });
    group = rows.length
      ? { id: FAVORITES, label: msg('Favorites'), open: true, rows }
      : null;
    known.set(raw, group);
  }
  return group;
}
