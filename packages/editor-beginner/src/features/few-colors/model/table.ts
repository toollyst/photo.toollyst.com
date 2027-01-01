import { normalizeTable, type TableColor } from '@photo/engine';

/*
 * The colors a picture in few colors is drawn in, and what is done to them
 * by hand. What the layer has (`kept`) is those a person holds on to, each
 * maybe drawn as another; the rest are chosen from the picture. Pure.
 */

/** As many as a table may have. */
export const MOST = 256;

/** What a color of the table is drawn as. */
export const drawnOf = (kept: readonly TableColor[], color: string) =>
  kept.find((each) => each.color === color)?.as ?? color;

/** `color` held in the table, drawn as `as`; as itself when that is it. */
export const turned = (
  kept: readonly TableColor[],
  color: string,
  as: string,
): TableColor[] => {
  const next = as === color ? { color } : { color, as };
  return kept.some((each) => each.color === color)
    ? kept.map((each) => (each.color === color ? next : each))
    : [...kept, next];
};

/** `color` no longer held. */
export const without = (kept: readonly TableColor[], color: string) =>
  kept.filter((each) => each.color !== color);

/** All the colors there are, as a list of one's own: as they are drawn now. */
export const ownOf = (
  kept: readonly TableColor[],
  shown: readonly string[],
): TableColor[] =>
  normalizeTable(
    shown.map((color) => {
      const as = drawnOf(kept, color);
      return as === color ? { color } : { color, as };
    }),
    MOST,
  );

/** One more of one's own, unlike those there are. */
export const withOneMore = (
  own: readonly TableColor[],
  first: string,
): { table: TableColor[]; color: string } => {
  const there = new Set(own.map(({ color }) => color));
  let color = first;
  for (let gray = 0; there.has(color); gray++) {
    color = `#${gray.toString(16).padStart(2, '0').repeat(3)}`;
  }
  return { table: [...own, { color }], color };
};
