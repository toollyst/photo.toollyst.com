import {
  LIBRARY_SORTS,
  type LibraryOrder,
  type PhotoFilter,
  startsDown,
} from '@photo/doc';
import { settings } from '@photo/editor/platform';
import { create } from 'zustand';

/*
 * How Home shows its photos: their order and size (kept on the device), what
 * they are filtered by, and which are picked, while the window is open: back
 * from a photo everything is as it was left.
 */

/** Which photos Home shows, before any filter: all, or those of one thing. */
export type LibraryPlace =
  | { kind: 'all' }
  | { kind: 'collection'; id: string }
  | { kind: 'person'; name: string }
  | { kind: 'keyword'; name: string }
  /** All of them, on a map. */
  | { kind: 'map' }
  /** Not photos: the faces found in them, to name. */
  | { kind: 'faces' };

/** What is beside the photos: the list of what they are in, and what is said of them. */
export type LibrarySides = { list: boolean; info: boolean };

type LibraryState = {
  place: LibraryPlace;
  sides: LibrarySides;
  order: LibraryOrder;
  /** A collection chosen by hand goes by the person's own order, whatever `order` is. */
  isOwn: boolean;
  /** How high a row of photos is, in px; null until the person says: the screen's own. */
  height: number | null;
  filter: PhotoFilter;
  /** The smart collection whose filter this is, while it is changed. */
  edits: string | null;
  /** The photos picked, by id. */
  picked: ReadonlySet<string>;
  /** Where a range starts: the photo picked or gone to last by itself. */
  anchor: string | null;
  /** The photo the keys are on. */
  at: string | null;
  /** The first that shows: where the keys come in while they are on none. */
  first: string | null;
};

export const NEWEST: LibraryOrder = { by: 'edited', down: true };

const ALL: LibraryPlace = { kind: 'all' };

export const useLibrary = create<LibraryState>()(() => ({
  place: ALL,
  sides: { list: false, info: false },
  order: NEWEST,
  isOwn: false,
  height: null,
  filter: {},
  edits: null,
  picked: new Set(),
  anchor: null,
  at: null,
  first: null,
}));

const { getState: now, setState: set } = useLibrary;

/** The smallest and the largest a row may be. */
export const HEIGHTS = { least: 72, most: 440 };

const SETTING = 'toollyst:library';

/** Under this wide the sides are sheets. */
const PHONE = 640;

/** The order and size as they were kept; called once the page is there. */
export function loadLibraryView() {
  try {
    const kept = JSON.parse(settings().get(SETTING) ?? 'null');
    const by = LIBRARY_SORTS.find((each) => each === kept?.by);
    const height = Number(kept?.height);
    set({
      ...(by ? { order: { by, down: kept.down === true } } : {}),
      isOwn: kept?.own === true,
      ...(height > 0
        ? {
            height: Math.min(HEIGHTS.most, Math.max(HEIGHTS.least, height)),
          }
        : {}),
      // A phone's come up over the photos: only when asked for.
      ...(window.innerWidth >= PHONE
        ? { sides: { list: kept?.list === true, info: kept?.info === true } }
        : {}),
    });
  } catch {
    // Not kept, or not ours: as it comes.
  }
}

function keepView() {
  const { order, isOwn, height, sides } = now();
  try {
    settings().set(
      SETTING,
      JSON.stringify({ ...order, own: isOwn, height, ...sides }),
    );
  } catch {
    // The device refuses to remember: it lasts until the window goes.
  }
}

/** Puts the photos in order by something: what is so already turns round. */
export function sortLibrary(by: LibraryOrder['by']) {
  const { order, isOwn } = now();
  set({
    isOwn: false,
    order:
      order.by === by && !(isOwn && inHand())
        ? { by, down: !order.down }
        : { by, down: startsDown(by) },
  });
  keepView();
}

/** Whether the place is a collection, which may have an order of its own. */
const inHand = () => now().place.kind === 'collection';

/** Puts a collection's photos in the person's own order. */
export function sortByOwn() {
  set({ isOwn: true });
  keepView();
}

export function sizeLibrary(height: number) {
  set({
    height: Math.round(Math.min(HEIGHTS.most, Math.max(HEIGHTS.least, height))),
  });
  keepView();
}

/** A window this narrow has room for one side beside the photos. */
const BOTH = 1024;

/** Shows a side, or puts it away. */
export function showSide(side: keyof LibrarySides, isOn: boolean) {
  const { sides } = now();
  const alone = isOn && window.innerWidth < BOTH;
  set({
    sides: alone
      ? { list: false, info: false, [side]: true }
      : { ...sides, [side]: isOn },
  });
  keepView();
}

/** Goes to the photos of one thing; none stays picked. */
export function goToPlace(place: LibraryPlace) {
  set({ place, edits: null, picked: new Set(), anchor: null, at: null });
}

/** Changes what the photos are filtered by: a rule set to undefined is off. */
export function filterLibrary(change: Partial<PhotoFilter>) {
  const filter = { ...now().filter, ...change };
  for (const key of Object.keys(filter) as (keyof PhotoFilter)[]) {
    const value = filter[key];
    if (value === undefined || (Array.isArray(value) && !value.length)) {
      delete filter[key];
    }
  }
  set({ filter });
}

export const clearFilter = () => set({ filter: {}, edits: null });

/** Every photo: no filter, and from no one place. */
export function showAll() {
  clearFilter();
  if (now().place.kind !== 'all') goToPlace(ALL);
}

/**
 * The filter a smart collection made now would have: the rules on, with the
 * person or the keyword the photos are of. Null where there is none to
 * make: no rule, or in a collection, which no rule can say.
 */
export function smartFilter(
  { filter, place }: Pick<LibraryState, 'filter' | 'place'> = now(),
): PhotoFilter | null {
  if (place.kind === 'collection' || place.kind === 'faces') return null;
  const more =
    place.kind === 'keyword'
      ? { keywords: [...(filter.keywords ?? []), place.name] }
      : place.kind === 'person'
        ? { people: [...(filter.people ?? []), place.name] }
        : {};
  const all = { ...filter, ...more };
  return rulesOn(all) ? all : null;
}

/** How many rules are on. */
export const rulesOn = (filter: PhotoFilter) => {
  const { takenTo: _, text, ...rest } = filter;
  return Object.keys(rest).length + (text?.trim() ? 1 : 0);
};

// Picking photos.

export const pickNone = () => set({ picked: new Set(), anchor: null });

/** Picks these photos and no others. */
export const pickAll = (ids: readonly string[]) =>
  set({ picked: new Set(ids) });

/** Picks a photo with the others, or takes it out of them. */
export function togglePick(id: string) {
  const picked = new Set(now().picked);
  if (!picked.delete(id)) picked.add(id);
  set({ picked, anchor: id, at: id });
}

/** Picks every photo from the last one picked to this one, in the order they show. */
export function pickTo(id: string, shown: readonly string[]) {
  const { picked, anchor } = now();
  const from = anchor ? shown.indexOf(anchor) : -1;
  const to = shown.indexOf(id);
  if (to < 0) return;
  const range =
    from < 0 ? [id] : shown.slice(Math.min(from, to), Math.max(from, to) + 1);
  set({
    picked: new Set([...picked, ...range]),
    anchor: from < 0 ? id : anchor,
    at: id,
  });
}

/** The keys go to a photo. */
export const goTo = (id: string | null) => set({ at: id, anchor: id });

/** Picked photos that are no longer there, or no longer shown, aren't picked. */
export function keepPicked(shown: ReadonlySet<string>) {
  const { picked, at, anchor } = now();
  if ([...picked].every((id) => shown.has(id))) {
    if (at && !shown.has(at)) set({ at: null });
    return;
  }
  set({
    picked: new Set([...picked].filter((id) => shown.has(id))),
    anchor: anchor && shown.has(anchor) ? anchor : null,
    at: at && shown.has(at) ? at : null,
  });
}

/** What an action on a photo acts on: those picked when it is one of them, else it alone. */
export const actingOn = (id: string | null): string[] => {
  const { picked } = now();
  if (id === null || picked.has(id)) return [...picked];
  return [id];
};

/** Starts from a smart collection's filter, to change it. */
export const editSmart = (id: string, filter: PhotoFilter) =>
  set({ place: ALL, filter, edits: id, picked: new Set() });
