import { type Collection, isSmart } from '@photo/doc';
import {
  changePhotoCollections,
  collectPhotos,
  createCollection,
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
  useLibrary,
} from './library';

/*
 * What is done to collections from Home. Each change says what it did, with
 * Undo; no photo ever goes with its collection.
 */

/** What a name is asked for. */
export type NameAsk =
  /** A new collection of these photos, or of whatever the filter finds. */
  { make: { works: readonly string[] } | 'smart' } | { rename: Collection };

export const useNameAsk = create<{ ask: NameAsk | null }>()(() => ({
  ask: null,
}));

export const askName = (ask: NameAsk | null) => useNameAsk.setState({ ask });

/** Does what a name was asked for. */
export function named(ask: NameAsk, name: string) {
  if ('rename' in ask) return kept(renameCollection(ask.rename.id, name));
  if (ask.make !== 'smart') {
    const { works } = ask.make;
    return kept(
      createCollection(name, { works }).then((id) => {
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
  if (isSmart(collection)) return;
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
                each.id === collection.id && !isSmart(each)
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
  const at = (useCollectionsStore.getState().collections ?? []).findIndex(
    ({ id }) => id === collection.id,
  );
  void kept(
    changePhotoCollections((all) =>
      all.filter(({ id }) => id !== collection.id),
    ).then(() => {
      if (place.kind === 'collection' && place.id === collection.id) {
        goToPlace({ kind: 'all' });
      }
      const notice = toast.add({
        title: translate('{name} is gone', {
          name: noticeName(collection.name),
        }),
        description: translate('Its photos are where they were.'),
        actionProps: undo(() => {
          toast.close(notice);
          return kept(
            changePhotoCollections((all) =>
              all.some(({ id }) => id === collection.id)
                ? null
                : all.toSpliced(Math.max(0, at), 0, collection),
            ),
          );
        }),
      });
    }),
  );
}

type HandCollection = Extract<Collection, { works: string[] }>;

const handOf = (
  place: LibraryPlace,
  collections: readonly Collection[] | null,
): HandCollection | null => {
  if (place.kind !== 'collection') return null;
  const found = collections?.find(({ id }) => id === place.id);
  return found && !isSmart(found) ? found : null;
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
