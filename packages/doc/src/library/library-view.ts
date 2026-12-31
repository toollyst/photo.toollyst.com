import {
  COLOR_LABELS,
  type ColorLabel,
  type LibraryItem,
  takenOf,
} from './library';

/*
 * The library's grid as data: in which order its photos come, and what
 * there is to filter them by (Lightroom's Sort menu and Metadata columns).
 * Pure: the editor's screens draw it.
 */

/** What photos are put in order by. */
export const LIBRARY_SORTS = [
  'edited',
  'added',
  'taken',
  'name',
  'rating',
  'space',
] as const;

export type LibrarySort = (typeof LIBRARY_SORTS)[number];

/** An order: by what, and whether the largest (the latest, Z) comes first. */
export type LibraryOrder = { by: LibrarySort; down: boolean };

/** The way each starts: the latest, the best and the largest first, names from A. */
export const startsDown = (by: LibrarySort) => by !== 'name';

/** Names as a person reads them: "IMG_2" before "IMG_10". */
const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * Photos in an order. Those it says nothing of (no capture time, no stars)
 * come last whichever way it goes; those it can't tell apart go by when
 * they were taken, then by name, so a burst stays in its order. `space`:
 * the bytes each takes on the device, by id.
 */
export function sortItems<Item extends LibraryItem>(
  items: readonly Item[],
  { by, down }: LibraryOrder,
  space: ReadonlyMap<string, number> = new Map(),
): Item[] {
  const keyOf = (item: Item): number | null => {
    if (by === 'edited') return item.updatedAt;
    if (by === 'added') return item.createdAt;
    if (by === 'rating') return item.info.rating || null;
    if (by === 'space') return space.get(item.id) || null;
    return takenOf(item.info, item.file);
  };
  const keyed = items.map((item) => ({
    item,
    value: by === 'name' ? 0 : keyOf(item),
    taken: takenOf(item.info, item.file) ?? 0,
  }));
  const way = down ? -1 : 1;
  keyed.sort((a, b) => {
    if (by === 'name') {
      const first = names.compare(a.item.name, b.item.name);
      if (first) return first * way;
    } else if (a.value !== b.value) {
      if (a.value === null) return 1;
      if (b.value === null) return -1;
      return (a.value - b.value) * way;
    }
    return (
      a.taken - b.taken ||
      names.compare(a.item.name, b.item.name) ||
      (a.item.id < b.item.id ? -1 : 1)
    );
  });
  return keyed.map(({ item }) => item);
}

/** One thing to filter by, and how many photos have it. */
export type LibraryFacet<Value = string> = { value: Value; count: number };

/** What there is to filter photos by. */
export type LibraryFacets = {
  cameras: LibraryFacet[];
  keywords: LibraryFacet[];
  /** Months they were taken in, "2026-09", the latest first. */
  months: LibraryFacet[];
  labels: LibraryFacet<ColorLabel>[];
};

/**
 * What there is to filter these photos by, each once and how many photos
 * have it: cameras and keywords the most first, a keyword in the letters it
 * was first written in.
 */
export function libraryFacets(items: readonly LibraryItem[]): LibraryFacets {
  const cameras = new Map<string, number>();
  const keywords = new Map<string, { value: string; count: number }>();
  const months = new Map<string, number>();
  const labels = new Map<ColorLabel, number>();
  const add = <Key>(counts: Map<Key, number>, key: Key) =>
    counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const { info, file } of items) {
    if (file?.camera) add(cameras, file.camera);
    const seen = new Set<string>();
    for (const value of [...info.keywords, ...(file?.keywords ?? [])]) {
      const key = value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const facet = keywords.get(key);
      if (facet) facet.count += 1;
      else keywords.set(key, { value, count: 1 });
    }
    const taken = takenOf(info, file);
    if (taken !== null) add(months, new Date(taken).toISOString().slice(0, 7));
    if (info.label) add(labels, info.label);
  }
  const most = (a: LibraryFacet, b: LibraryFacet) =>
    b.count - a.count || names.compare(a.value, b.value);
  const facets = (counts: Map<string, number>) =>
    [...counts].map(([value, count]) => ({ value, count }));
  return {
    cameras: facets(cameras).sort(most),
    keywords: [...keywords.values()].sort(most),
    months: facets(months).sort((a, b) => (a.value < b.value ? 1 : -1)),
    labels: COLOR_LABELS.flatMap((value) => {
      const count = labels.get(value);
      return count ? [{ value, count }] : [];
    }),
  };
}

/** A month ("2026-09") as a filter's days: from its first moment to its last. */
export function monthTaken(month: string): {
  takenFrom: number;
  takenTo: number;
} {
  const [year, number] = month.split('-').map(Number);
  return {
    takenFrom: Date.UTC(year, number - 1),
    takenTo: Date.UTC(year, number) - 1,
  };
}
