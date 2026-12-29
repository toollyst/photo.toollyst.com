import type { LayerPlace } from '@photo/doc';
import type { ListedLayer } from '@photo/editor';

/*
 * Where layers dragged in the list would go: by the gap between rows the
 * pointer is nearest to and, where a layer ends there, by how far in it is
 * held. Over the middle of a layer with others in it, into that one.
 */

/** One place a gap stands for: as deep as `depth`. */
export type GapPlace = { depth: number; place: LayerPlace };

/** Whether a row is a layer things can be put in: one with several in it, or none. */
export const holdsOthers = ({ node }: ListedLayer) =>
  !!node.group?.board && !node.thing;

/**
 * The places of the gap over row `gap` (as many as there are rows: under
 * the lowest), the shallowest first. Rows that move (`moving`) are as if
 * they weren't there.
 */
export function placesOf(
  rows: readonly ListedLayer[],
  gap: number,
  moving: ReadonlySet<ListedLayer>,
): GapPlace[] {
  let up = gap - 1;
  while (up >= 0 && moving.has(rows[up])) up--;
  let down = gap;
  while (down < rows.length && moving.has(rows[down])) down++;
  const above = rows[up];
  const below = rows[down];
  if (!above) {
    return below
      ? [{ depth: below.depth, place: { at: 'over', id: below.node.id } }]
      : [];
  }
  // Right under a layer that lists what is in it: on top of what is in it.
  if (above.open) {
    if (above.node.group?.board && !above.node.thing) {
      return [
        {
          depth: above.depth + 1,
          place: { at: 'in', id: above.node.id },
        },
      ];
    }
    if (below && below.depth > above.depth) {
      return [{ depth: below.depth, place: { at: 'over', id: below.node.id } }];
    }
  }
  const least = below?.depth ?? 0;
  const places: GapPlace[] = [];
  let depth = above.depth + 1;
  for (let at = up; at >= 0 && depth > least; at--) {
    const row = rows[at];
    if (row.depth >= depth || moving.has(row)) continue;
    depth = row.depth;
    places.unshift({ depth, place: { at: 'under', id: row.node.id } });
  }
  return places;
}

/** The one of a gap's places nearest to a depth. */
export const placeAt = (
  places: readonly GapPlace[],
  depth: number,
): GapPlace | undefined =>
  places.reduce<GapPlace | undefined>(
    (best, each) =>
      !best || Math.abs(each.depth - depth) < Math.abs(best.depth - depth)
        ? each
        : best,
    undefined,
  );

/** The rows that go with those picked: they, and what is listed in them. */
export function movingRows(
  rows: readonly ListedLayer[],
  isPicked: (row: ListedLayer) => boolean,
): Set<ListedLayer> {
  const moving = new Set<ListedLayer>();
  let under = -1;
  for (const row of rows) {
    if (under >= 0 && row.depth > under) {
      moving.add(row);
      continue;
    }
    under = -1;
    if (!isPicked(row)) continue;
    moving.add(row);
    under = row.depth;
  }
  return moving;
}
