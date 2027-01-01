import {
  broaderKeywords,
  type Collection,
  collectionItems,
  filterItems,
  inOwnOrder,
  type LibraryFacets,
  libraryFacets,
  type PhotoFilter,
  peopleIn,
  placeOf,
  type StackedItem,
  sortItems,
  stackedItems,
} from '@photo/doc';
import {
  loadCollections,
  loadKeywordList,
  loadPeople,
  loadPublished,
  loadSmall,
  loadStacks,
  loadWatched,
  loadWorks,
  tidyTakenWorks,
  useCollectionsStore,
  useKeywordListStore,
  useLooksStore,
  usePeopleStore,
  useStacksStore,
  useWorksStore,
  type Work,
  worksSpace,
} from '@photo/editor';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import { isHere, useMap } from '../../../shared/model/map';
import { handOf } from './collections';
import { type LibraryPlace, rulesOn, useLibrary } from './library';
import { findShowing, useVisualSearch } from './visual-search';

/** A photo of Home's as the grid shows it. */
export type ShownPhoto = StackedItem<Work>;

const NONE: Work[] = [];

/** Reads what the device keeps of the photos, once Home is there. */
function useKept() {
  useEffect(() => {
    // Those taken off the list when the app last went are let go after.
    void loadWorks().then(tidyTakenWorks);
    // One that doesn't read says so itself; the photos show all the same.
    void loadStacks().catch(() => {});
    void loadKeywordList().catch(() => {});
    void loadPeople().catch(() => {});
    void loadCollections().catch(() => {});
    void loadPublished().catch(() => {});
    void loadSmall().catch(() => {});
    void loadWatched().catch(() => {});
  }, []);
}

/** What each work takes on the device, asked only while the photos go by it. */
function useSpace(works: Work[] | null, on: boolean) {
  const [space, setSpace] = useState<ReadonlyMap<string, number> | null>(null);
  useEffect(() => {
    if (!on || !works) return;
    let isOn = true;
    void worksSpace().then((found) => {
      if (isOn) setSpace(found);
    });
    return () => {
      isOn = false;
    };
  }, [on, works]);
  return on ? space : null;
}

/** What the keyword list and People view add to a photo, when there is any. */
function useTold(works: Work[]) {
  const list = useKeywordListStore((s) => s.list);
  const people = usePeopleStore((s) => s.people);
  return useMemo(() => {
    const named = !!people?.people.length;
    if (!list?.length && !named) return works;
    return works.map((work) => ({
      ...work,
      ...(list?.length
        ? { broader: broaderKeywords(list, work.info.keywords) }
        : {}),
      ...(people && named ? { people: peopleIn(people, work.id) } : {}),
    }));
  }, [works, list, people]);
}

export type ShownLibrary = {
  /** Null until they are read from the device. */
  works: Work[] | null;
  /** All of them with what the lists add: what the side counts, and the keywords come from. */
  told: Work[];
  /** How many there are where the person is (`useLibrary.place`). */
  here: number;
  /** Those the filter finds, in order, a closed stack as one. */
  shown: ShownPhoto[];
  /** Every one the filter finds: on the map, whatever is listed beside it. */
  all: Work[];
  /** How many the filter finds, those in closed stacks too. */
  found: number;
  /** What there is to filter by. */
  facets: LibraryFacets;
  space: ReadonlyMap<string, number> | null;
};

/** Home's photos as they show now. */
export function useShownPhotos(): ShownLibrary {
  useKept();
  const works = useWorksStore((s) => s.works);
  const stacks = useStacksStore((s) => s.stacks);
  const order = useLibrary((s) => s.order);
  // Typing comes first: the photos follow the words when there is time.
  const filter = useDeferredValue(useLibrary((s) => s.filter));
  const space = useSpace(works, order.by === 'space');
  const told = useTold(works ?? NONE);
  const collections = useCollectionsStore((s) => s.collections);
  const place = useLibrary((s) => s.place);
  const isOwn = useLibrary((s) => s.isOwn);
  const hand = useMemo(
    () => (isOwn ? handOf(place, collections) : null),
    [isOwn, place, collections],
  );
  const those = useMemo(
    () => inPlace(told, place, collections),
    [told, place, collections],
  );
  const sorted = useMemo(
    () =>
      hand
        ? inOwnOrder(hand, those)
        : sortItems(those, order, space ?? undefined),
    [those, order, space, hand],
  );
  const showing = useShowing(filter.text);
  const all = useMemo(
    () => withShowing(findIn(sorted, filter), sorted, filter, showing),
    [sorted, filter, showing],
  );
  const found = useListed(all, place.kind === 'map');
  const shown = useMemo(
    () => stackedItems(found, stacks ?? []),
    [found, stacks],
  );
  const facets = useMemo(() => libraryFacets(those), [those]);
  return {
    works,
    told,
    here: those.length,
    shown,
    all,
    found: found.length,
    facets,
    space,
  };
}

/** The photos that show what is looked for, the closest first; the device may not know. */
function useShowing(text = ''): readonly string[] | null {
  const count = useLooksStore((s) => s.count);
  const found = useVisualSearch((s) => s.found);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again once what is kept of the photos was read
  useEffect(() => findShowing(text), [text, count === null]);
  return found && found.text === text.trim() ? found.ids : null;
}

/** Those the filter finds, then those that show what is looked for and follow its other rules. */
function withShowing(
  found: Work[],
  works: Work[],
  { text: _, ...rest }: PhotoFilter,
  showing: readonly string[] | null,
): Work[] {
  if (!showing?.length) return found;
  const has = new Set(found.map(({ id }) => id));
  const others = new Map(
    findIn(works, rest).flatMap((work) =>
      has.has(work.id) ? [] : [[work.id, work] as const],
    ),
  );
  return [...found, ...showing.flatMap((id) => others.get(id) ?? [])];
}

/** Those listed beside the map: on what it shows, and any picked; or with no place. */
function useListed(works: Work[], onMap: boolean): Work[] {
  const list = useMap((s) => s.list);
  const view = useDeferredValue(useMap((s) => s.rested));
  const size = useMap((s) => s.size);
  const picked = useLibrary((s) => (onMap ? s.picked : null));
  return useMemo(() => {
    if (!onMap) return works;
    if (list === 'none') {
      return works.filter(({ info, file }) => !placeOf(info, file));
    }
    return view
      ? works.filter((work) => isHere(work, view, size) || picked?.has(work.id))
      : [];
  }, [works, onMap, list, view, size, picked]);
}

/** The photos of one thing. */
function inPlace(
  works: Work[],
  place: LibraryPlace,
  collections: readonly Collection[] | null,
): Work[] {
  switch (place.kind) {
    case 'all':
    case 'map':
      return works;
    case 'faces':
      return [];
    case 'person':
      return filterItems(works, { people: [place.name] }, Date.now());
    case 'keyword':
      return filterItems(works, { keywords: [place.name] }, Date.now());
    case 'collection': {
      const collection = collections?.find(({ id }) => id === place.id);
      return collection
        ? collectionItems(collection, works, Date.now(), collections ?? [])
        : [];
    }
  }
}

const findIn = (works: Work[], filter: PhotoFilter) =>
  rulesOn(filter) ? filterItems(works, filter, Date.now()) : works;
