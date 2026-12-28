import {
  broaderKeywords,
  filterItems,
  type LibraryFacets,
  libraryFacets,
  type PhotoFilter,
  peopleIn,
  type StackedItem,
  sortItems,
  stackedItems,
} from '@photo/doc';
import {
  loadKeywordList,
  loadPeople,
  loadStacks,
  loadWorks,
  tidyTakenWorks,
  useKeywordListStore,
  usePeopleStore,
  useStacksStore,
  useWorksStore,
  type Work,
  worksSpace,
} from '@photo/editor';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';

import { rulesOn, useLibrary } from './library';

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
  /** Those the filter finds, in order, a closed stack as one. */
  shown: ShownPhoto[];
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
  const sorted = useMemo(
    () => sortItems(told, order, space ?? undefined),
    [told, order, space],
  );
  const found = useMemo(() => findIn(sorted, filter), [sorted, filter]);
  const shown = useMemo(
    () => stackedItems(found, stacks ?? []),
    [found, stacks],
  );
  const facets = useMemo(() => libraryFacets(told), [told]);
  return { works, shown, found: found.length, facets, space };
}

const findIn = (works: Work[], filter: PhotoFilter) =>
  rulesOn(filter) ? filterItems(works, filter, Date.now()) : works;
