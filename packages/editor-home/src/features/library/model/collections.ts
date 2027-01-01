import {
  type Collection,
  type HandCollection,
  isHand,
  isSet,
  orderWorks,
  removeCollection,
} from '@photo/doc';
import {
  changePhotoCollections,
  collectPhotos,
  createCollection,
  orderInCollection,
  putCollectionIn,
  renameCollection,
  setSmartCollection,
  translate,
  useCollectionsStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { noticeName } from '../../../shared/lib/narrow';
import { kept } from '../../../shared/model/marks';
import {
  clearFilter,
  goToPlace,
  type LibraryPlace,
  smartFilter,
  sortByOwn,
  useLibrary,
} from './library';

/*
 * What is done to collections from Home. Each change says what it did, with
 * Undo; no photo ever goes with its collection.
 */

/** What a name is asked for. */
export type NameAsk =
  /** A new collection of these photos, or of whatever the filter finds. */
  | { make: { works: readonly string[] } | 'smart' | 'set'; into?: string }
  | { rename: Collection };

export const useNameAsk = create<{ ask: NameAsk | null }>()(() => ({
  ask: null,
}));

export const askName = (ask: NameAsk | null) => useNameAsk.setState({ ask });

/** Does what a name was asked for. */
export function named(ask: NameAsk, name: string) {
  if ('rename' in ask) return kept(renameCollection(ask.rename.id, name));
  const { into } = ask;
  if (ask.make === 'set') {
    return kept(createCollection(name, { set: true }, into));
  }
  if (ask.make !== 'smart') {
    const { works } = ask.make;
    return kept(
      createCollection(name, { works }, into).then((id) => {
        // One started empty is where its photos will come: gone to.
        if (!works.length) goToPlace({ kind: 'collection', id });
        else tellIn(works.length, name);
      }),
    );
  }
  const smart = smartFilter();
  if (!smart) return;
  return kept(
    createCollection(name, { smart }).then((id) => {
      clearFilter();
      goToPlace({ kind: 'collection', id });
    }),
  );
}

/** Keeps the filter as the smart collection's it came from. */
export async function keepSmart(id: string) {
  const smart = smartFilter();
  if (!smart) return;
  await kept(setSmartCollection(id, smart));
  clearFilter();
  goToPlace({ kind: 'collection', id });
}

function tellIn(count: number, name: string) {
  const to = noticeName(name);
  toast.add({
    type: 'success',
    title:
      count === 1
        ? translate('1 photo is in {name}', { name: to })
        : translate('{count} photos are in {name}', { count, name: to }),
  });
}

/** Puts photos in a collection chosen by hand. */
export function putIn(collection: Collection, ids: readonly string[]) {
  return kept(
    collectPhotos(collection.id, ids).then(() =>
      tellIn(ids.length, collection.name),
    ),
  );
}

const undo = (run: () => unknown) => ({
  children: translate('Undo'),
  onClick: () => void run(),
});

/** Takes photos out of a collection; they stay everywhere else. */
export function takeOut(collection: Collection, ids: readonly string[]) {
  if (!isHand(collection)) return;
  const were = collection.works;
  void kept(
    collectPhotos(collection.id, ids, true).then(() => {
      const name = noticeName(collection.name);
      const notice = toast.add({
        title:
          ids.length === 1
            ? translate('Taken out of {name}', { name })
            : translate('{count} photos taken out of {name}', {
                count: ids.length,
                name,
              }),
        actionProps: undo(() => {
          toast.close(notice);
          // Where they were among the others.
          return kept(
            changePhotoCollections((all) =>
              all.map((each) =>
                each.id === collection.id && isHand(each)
                  ? {
                      ...each,
                      works: [
                        ...were,
                        ...each.works.filter((id) => !were.includes(id)),
                      ],
                    }
                  : each,
              ),
            ),
          );
        }),
      });
    }),
  );
}

/** Takes a collection away, its photos staying where they are. */
export function dropCollection(collection: Collection) {
  const { place } = useLibrary.getState();
  const before = useCollectionsStore.getState().collections ?? [];
  const at = before.findIndex(({ id }) => id === collection.id);
  /** What was in it, when it is a set: back in it with Undo. */
  const held = new Set(
    before.flatMap((each) => (each.in === collection.id ? [each.id] : [])),
  );
  void kept(
    changePhotoCollections((all) => removeCollection(all, collection.id)).then(
      () => {
        if (place.kind === 'collection' && place.id === collection.id) {
          goToPlace({ kind: 'all' });
        }
        const notice = toast.add({
          title: translate('{name} is gone', {
            name: noticeName(collection.name),
          }),
          description: isSet(collection)
            ? translate('What was in it is where it was.')
            : translate('Its photos are where they were.'),
          actionProps: undo(() => {
            toast.close(notice);
            return kept(
              changePhotoCollections((all) =>
                all.some(({ id }) => id === collection.id)
                  ? null
                  : all
                      .toSpliced(Math.max(0, at), 0, collection)
                      .map((each) =>
                        held.has(each.id)
                          ? { ...each, in: collection.id }
                          : each,
                      ),
              ),
            );
          }),
        });
      },
    ),
  );
}

/** The collection a place is, when its photos are chosen by hand. */
export const handOf = (
  place: LibraryPlace,
  collections: readonly Collection[] | null,
): HandCollection | null => {
  if (place.kind !== 'collection') return null;
  const found = collections?.find(({ id }) => id === place.id);
  return found && isHand(found) ? found : null;
};

/** The collection Home is in, when it is one chosen by hand. */
export const handCollection = () =>
  handOf(
    useLibrary.getState().place,
    useCollectionsStore.getState().collections,
  );

export const useHandCollection = () =>
  handOf(
    useLibrary((s) => s.place),
    useCollectionsStore((s) => s.collections),
  );

/** Puts a collection, or a set, in a set; null: in none. */
export const putInSet = (id: string, into: string | null) =>
  kept(putCollectionIn(id, into));

/**
 * Puts photos of the collection Home is in before another of them, or last.
 * As they go by something else, they first take the order they show in.
 */
export function arrange(
  ids: readonly string[],
  before: string | null,
  inOrder: readonly string[],
) {
  const hand = handCollection();
  if (!hand || !ids.length) return;
  const { isOwn } = useLibrary.getState();
  if (isOwn) return kept(orderInCollection(hand.id, ids, before));
  return kept(
    changePhotoCollections((all) => {
      const now = all.map((each) =>
        each.id === hand.id && isHand(each)
          ? { ...each, works: [...new Set([...inOrder, ...each.works])] }
          : each,
      );
      return orderWorks(now, hand.id, ids, before) ?? now;
    }).then(sortByOwn),
  );
}
