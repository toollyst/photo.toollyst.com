import {
  clean,
  filterItems,
  isObject,
  isString,
  type LibraryItem,
  type PhotoFilter,
  readFilter,
} from './library';

/*
 * Collections, as Lightroom's: photos put together by name, chosen by hand
 * in an order of their own, or whichever a filter finds; and sets, which
 * hold collections and other sets. Pure: the editor keeps the list.
 */

type Named = {
  id: string;
  name: string;
  /** The set it is in, by id; none: at the top. */
  in?: string;
};

/**
 * A named set of photos (by work id): chosen by hand, in the person's own
 * order; smart, its photos whichever its filter finds now; or a set of
 * collections, whose photos are theirs.
 */
export type Collection = Named &
  ({ works: string[] } | { smart: PhotoFilter } | { set: true });

export type HandCollection = Extract<Collection, { works: string[] }>;

/** A collection's name, as long as given (Lightroom has no limit; RT-139, was 80). */
const collectionName = (name: string) =>
  clean(name, Number.POSITIVE_INFINITY) || 'Collection';

/** Whether it is a smart collection. */
export const isSmart = (
  collection: Collection,
): collection is Extract<Collection, { smart: PhotoFilter }> =>
  'smart' in collection;

/** Whether it holds collections, not photos of its own. */
export const isSet = (
  collection: Collection,
): collection is Extract<Collection, { set: true }> => 'set' in collection;

/** Whether its photos are chosen by hand. */
export const isHand = (collection: Collection): collection is HandCollection =>
  'works' in collection;

/** Each in a set that is there and that isn't in it: else at the top. */
function tidy(collections: readonly Collection[]): Collection[] {
  const sets = new Map(
    collections.filter(isSet).map((each) => [each.id, each]),
  );
  return collections.map((each) => {
    if (each.in === undefined) return each;
    const seen = new Set([each.id]);
    let up = sets.get(each.in);
    const isIn = !!up;
    while (up && !seen.has(up.id)) {
      seen.add(up.id);
      up = up.in === undefined ? undefined : sets.get(up.in);
    }
    if (isIn && !up) return each;
    const { in: _, ...top } = each;
    return top;
  });
}

/** Collections as kept, read back; damaged ones are left out. */
export function readCollections(raw: unknown): Collection[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return tidy(
    raw.flatMap((each): Collection[] => {
      if (!isObject(each) || !isString(each.id) || !each.id) return [];
      if (seen.has(each.id) || !isString(each.name)) return [];
      seen.add(each.id);
      const named: Named = {
        id: each.id,
        name: collectionName(each.name),
        ...(isString(each.in) && each.in ? { in: each.in } : {}),
      };
      if (each.set === true) return [{ ...named, set: true }];
      if (isObject(each.smart)) {
        return [{ ...named, smart: readFilter(each.smart) }];
      }
      if (!Array.isArray(each.works)) return [];
      return [{ ...named, works: [...new Set(each.works.filter(isString))] }];
    }),
  );
}

/** What a new collection is. */
export type NewCollection =
  | { works: readonly string[] }
  | { smart: PhotoFilter }
  | { set: true };

/**
 * Adds a collection at the end: with these photos, smart with a filter, or
 * a set for others; in a set when `into` is one. Returns the collections
 * and the new one's id.
 */
export function addCollection(
  collections: readonly Collection[],
  name: string,
  what: NewCollection,
  id: string = crypto.randomUUID(),
  into: string | null = null,
): { collections: Collection[]; id: string } {
  const named: Named = {
    id,
    name: collectionName(name),
    ...(into === null ? {} : { in: into }),
  };
  const made: Collection =
    'smart' in what
      ? { ...named, smart: readFilter(what.smart) }
      : 'set' in what
        ? { ...named, set: true }
        : { ...named, works: [...new Set(what.works)] };
  return { collections: tidy([...collections, made]), id };
}

const changed = (
  collections: readonly Collection[],
  id: string,
  change: (collection: Collection) => Collection,
): Collection[] | null => {
  const at = collections.findIndex((each) => each.id === id);
  if (at < 0) return null;
  const next = [...collections];
  next[at] = change(collections[at]);
  return next;
};

/** Renames a collection; null when there is no such one. */
export const renameCollection = (
  collections: readonly Collection[],
  id: string,
  name: string,
) =>
  changed(collections, id, (collection) => ({
    ...collection,
    name: collectionName(name),
  }));

/** Puts a collection in a set, or at the top (null); null when it is so, when there is no such set, or when that one is in it. */
export function moveCollection(
  collections: readonly Collection[],
  id: string,
  into: string | null,
): Collection[] | null {
  const collection = collections.find((each) => each.id === id);
  if (!collection || (collection.in ?? null) === into) return null;
  if (into !== null) {
    const set = collections.find((each) => each.id === into);
    if (!set || !isSet(set)) return null;
    if (into === id || within(collections, id).has(into)) return null;
  }
  const { in: _, ...top } = collection;
  return changed(collections, id, () =>
    into === null ? top : { ...top, in: into },
  );
}

/**
 * Takes a collection away (never its photos); null when there is no such
 * one. What was in a set goes where the set was.
 */
export function removeCollection(
  collections: readonly Collection[],
  id: string,
): Collection[] | null {
  const gone = collections.find((each) => each.id === id);
  if (!gone) return null;
  return collections
    .filter((each) => each !== gone)
    .map((each) => {
      if (each.in !== id) return each;
      const { in: _, ...top } = each;
      return gone.in === undefined ? top : { ...top, in: gone.in };
    });
}

/**
 * Puts photos in a collection, or takes them out (`out`). Null when there is
 * no such collection, or its photos aren't chosen by hand.
 */
export function collectWorks(
  collections: readonly Collection[],
  id: string,
  works: readonly string[],
  out = false,
): Collection[] | null {
  const collection = collections.find((each) => each.id === id);
  if (!collection || !isHand(collection)) return null;
  return changed(collections, id, () => ({
    ...collection,
    works: out
      ? collection.works.filter((each) => !works.includes(each))
      : [...new Set([...collection.works, ...works])],
  }));
}

/**
 * Puts photos of a collection before another of its photos, or last
 * (null), in the order given: the person's own order. Null when nothing
 * moves, or its photos aren't chosen by hand.
 */
export function orderWorks(
  collections: readonly Collection[],
  id: string,
  works: readonly string[],
  before: string | null,
): Collection[] | null {
  const collection = collections.find((each) => each.id === id);
  if (!collection || !isHand(collection)) return null;
  const has = new Set(collection.works);
  const moved = new Set(works.filter((each) => has.has(each)));
  // Dropped on one of them: before the first after it that stays.
  let to = before === null ? -1 : collection.works.indexOf(before);
  while (to >= 0 && moved.has(collection.works[to])) {
    to = to + 1 < collection.works.length ? to + 1 : -1;
  }
  const mark = to < 0 ? null : collection.works[to];
  const rest = collection.works.filter((each) => !moved.has(each));
  const at = mark === null ? rest.length : rest.indexOf(mark);
  const next = rest.toSpliced(at, 0, ...moved);
  if (next.every((each, i) => each === collection.works[i])) return null;
  return changed(collections, id, () => ({ ...collection, works: next }));
}

/** Sets a smart collection's filter; null when there is no such smart one. */
export function setSmartFilter(
  collections: readonly Collection[],
  id: string,
  filter: PhotoFilter,
): Collection[] | null {
  const collection = collections.find((each) => each.id === id);
  if (!collection || !isSmart(collection)) return null;
  return changed(collections, id, () => ({
    ...collection,
    smart: readFilter(filter),
  }));
}

/** Photos that went (forgotten works) leave every collection. */
export function withoutWorks(
  collections: readonly Collection[],
  gone: readonly string[],
): Collection[] {
  return collections.map((collection) =>
    !isHand(collection) || !collection.works.some((id) => gone.includes(id))
      ? collection
      : {
          ...collection,
          works: collection.works.filter((id) => !gone.includes(id)),
        },
  );
}

/** Every collection and set in a set, however deep, by id. */
function within(collections: readonly Collection[], id: string): Set<string> {
  const inside = new Set<string>();
  const look = (set: string) => {
    for (const each of collections) {
      if (each.in !== set || inside.has(each.id)) continue;
      inside.add(each.id);
      if (isSet(each)) look(each.id);
    }
  };
  look(id);
  return inside;
}

/**
 * The photos in a collection, in the order of `items`; of a set, those of
 * all it holds (`collections`), each once.
 */
export function collectionItems<Item extends LibraryItem>(
  collection: Collection,
  items: readonly Item[],
  now: number,
  collections: readonly Collection[] = [],
): Item[] {
  if (isSmart(collection)) return filterItems(items, collection.smart, now);
  if (isHand(collection)) {
    const members = new Set(collection.works);
    return items.filter((item) => members.has(item.id));
  }
  const inside = within(collections, collection.id);
  const found = new Set(
    collections.flatMap((each) =>
      inside.has(each.id) && !isSet(each)
        ? collectionItems(each, items, now).map(({ id }) => id)
        : [],
    ),
  );
  return items.filter((item) => found.has(item.id));
}

/** Photos in the order the person gave a collection's; any it doesn't have last. */
export function inOwnOrder<Item extends { id: string }>(
  { works }: HandCollection,
  items: readonly Item[],
): Item[] {
  const places = new Map(works.map((id, at) => [id, at]));
  const placeOf = ({ id }: Item) => places.get(id) ?? works.length;
  return [...items].sort((a, b) => placeOf(a) - placeOf(b));
}

/** A collection as a list shows it: how deep it is, and whether a set is open. */
export type CollectionRow = {
  collection: Collection;
  depth: number;
  open: boolean;
};

/** The collections as a list shows them: a set, then what is in it, but those in `closed` sets. */
export function collectionRows(
  collections: readonly Collection[],
  closed: ReadonlySet<string> = new Set(),
): CollectionRow[] {
  const rows: CollectionRow[] = [];
  const list = (of: string | undefined, depth: number) => {
    for (const collection of collections) {
      if (collection.in !== of) continue;
      const open = isSet(collection) && !closed.has(collection.id);
      rows.push({ collection, depth, open });
      if (open) list(collection.id, depth + 1);
    }
  };
  list(undefined, 0);
  return rows;
}
