/*
 * A grid of things to pick from by their pictures (LUTs, profiles), in
 * sections that fold: its rows, and where the keys go in it. Pure.
 */

export type LookSection<T> = {
  id: string;
  /** Its heading; without one its things stand alone, never folded. */
  name?: string;
  open: boolean;
  items: readonly T[];
};

export type LookRow<T> =
  | { kind: 'head'; id: string; section: LookSection<T> }
  | { kind: 'items'; id: string; section: LookSection<T>; items: readonly T[] };

/** The room between two cells, and the narrowest one, in px. */
export const LOOK_GAP = 8;
const NARROWEST = 112;

/** How many stand side by side: two at the least. */
export const lookColumns = (width: number): number =>
  Math.max(2, Math.floor((width + LOOK_GAP) / (NARROWEST + LOOK_GAP)));

/** A thing's place in a section: the same thing can be in several. */
export const placeOf = (sectionId: string, itemId: string) =>
  `${sectionId} ${itemId}`;

export function lookRows<T>(
  sections: readonly LookSection<T>[],
  columns: number,
): LookRow<T>[] {
  return sections.flatMap((section): LookRow<T>[] => {
    const { id, name, open, items } = section;
    const rows: LookRow<T>[] =
      name === undefined ? [] : [{ kind: 'head', id, section }];
    if (!open && name !== undefined) return rows;
    for (let i = 0; i < items.length; i += columns) {
      rows.push({
        kind: 'items',
        id: `${id}#${i}`,
        section,
        items: items.slice(i, i + columns),
      });
    }
    return rows;
  });
}

/** Every place the focus can be, row by row: a heading's row has one. */
export const lookPlaces = <T extends { id: string }>(
  rows: readonly LookRow<T>[],
): string[][] =>
  rows.map((row) =>
    row.kind === 'head'
      ? [row.id]
      : row.items.map(({ id }) => placeOf(row.section.id, id)),
  );

/**
 * Where a key goes from a place: the arrows a cell or a row, stopping at
 * the edges as a grid's do; Home and End the row's ends, with ⌘ or Ctrl the
 * grid's; Page Up and Down as many rows as show. Null when the key is not
 * one of these.
 */
export function lookMove(
  places: readonly (readonly string[])[],
  at: string,
  { key, all, page }: { key: string; all: boolean; page: number },
): string | null {
  const row = places.findIndex((each) => each.includes(at));
  if (row < 0) return places[0]?.[0] ?? null;
  const column = places[row].indexOf(at);
  const inRow = (index: number, wanted: number): string => {
    const to = places[Math.min(places.length - 1, Math.max(0, index))];
    return to[Math.min(to.length - 1, wanted)];
  };
  switch (key) {
    case 'ArrowLeft':
      return inRow(row, Math.max(0, column - 1));
    case 'ArrowRight':
      return inRow(row, column + 1);
    case 'ArrowUp':
      return inRow(row - 1, column);
    case 'ArrowDown':
      return inRow(row + 1, column);
    case 'PageUp':
      return inRow(row - page, column);
    case 'PageDown':
      return inRow(row + page, column);
    case 'Home':
      return all ? inRow(0, 0) : inRow(row, 0);
    case 'End':
      return inRow(all ? places.length - 1 : row, Number.POSITIVE_INFINITY);
    default:
      return null;
  }
}
