import {
  bakeFlow,
  type Edit,
  type Element,
  elementAlone,
  elementAssets,
  elementEdited,
  elementFile,
  elementOf,
  followLibrary,
  freeName,
  type LibraryUpdate,
  leaveLibrary,
  libraryUpdates,
  linkedToLibrary,
  type PhotoDocument,
  placeElement,
  readElement,
  settle,
} from '@photo/doc';
import {
  addAsset,
  assetBlob,
  forgetAssets,
  layerFrame,
  type Photo,
  photoPorts,
  renderDocument,
  usePhotoStore,
} from '../../../entities/photo';
import { msg, translate } from '../../../shared/i18n';
import {
  keepInSharedLibrary,
  sharedLibrary,
  sharedLibraryItems,
  useSharedLibrary,
} from './library';

/*
 * Layers whole in the shared library: kept with all they draw and a
 * picture to know them by, put on another photo, and following the one in
 * the library when it is made anew and the person says so.
 */

/** How large the picture of one is, px on its longer side. */
const PICTURE = 320;

const freshPhoto = (photoId: string): Photo => {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(translate('The photo is not open.'));
  return photo;
};

const WHY = {
  nothing: msg('There is nothing on it to keep.'),
  others: msg(
    'It is drawn from another layer. Keep that one with it, or make it pixels first.',
  ),
};

/** The layers as an element, pictures of other open photos on them made pixels. */
async function elementFrom(
  photo: Photo,
  ids: readonly string[],
  name: string,
): Promise<Element> {
  const frame = layerFrame(photo);
  let document: PhotoDocument = photo;
  const named = new Map(ids.map((id) => [id, id]));
  for (;;) {
    const made = elementOf(document, [...named.values()], name, frame);
    if (!('problem' in made)) return made;
    if (made.problem !== 'photos')
      throw new Error(translate(WHY[made.problem]));
    for (const id of made.steps) {
      const flow = await bakeFlow(
        document,
        { kind: 'rasterize', id },
        photoPorts(photo.id, { document }),
      );
      const edit = 'make' in flow ? flow.make(document, []) : null;
      if (!edit) throw new Error(translate(WHY.nothing));
      document = settle(document, edit);
      for (const [asked, now] of named)
        if (now === id) named.set(asked, edit.result);
    }
  }
}

async function clear({ width, height }: { width: number; height: number }) {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d');
  return canvas.convertToBlob({ type: 'image/png' });
}

let runs = 0;

/** What an element looks like, small, on nothing. */
async function pictureOf(element: Element): Promise<Blob> {
  const { size, ...document } = elementAlone(element, PICTURE);
  runs += 1;
  return renderDocument(`library:${runs}`, await clear(size), document);
}

/**
 * Layers kept in the library by `name` (another number after one that is
 * taken), or in the place of the one there by the id `over`. The layer
 * they are is that one's from now on. What it is called there. Throws,
 * saying why, when it can't be kept.
 */
export async function keepLayers(
  photoId: string,
  ids: readonly string[],
  name: string,
  over?: string,
): Promise<{ id: string; name: string }> {
  const photo = freshPhoto(photoId);
  const taken = (await sharedLibrary()).filter(
    ({ kind, id }) => kind === 'elements' && id !== over,
  );
  const called = freeName(
    name,
    taken.map((each) => each.name),
  );
  const element = await elementFrom(photo, ids, called);
  const { id: file, text } = elementFile(element);
  const picture = `picture-${file}`;
  if (!assetBlob(file)) {
    addAsset(new Blob([text], { type: 'application/json' }), file);
  }
  addAsset(await pictureOf(element), picture);
  try {
    const kept = await keepInSharedLibrary(
      {
        elements: [
          {
            id: 'new',
            name: called,
            style: {
              file,
              picture,
              assets: elementAssets(element),
              size: {
                width: element.box.width * element.size.width,
                height: element.box.height * element.size.height,
              },
            },
          },
        ],
      },
      element.fonts,
      { over },
    );
    // The same as it was there: that one.
    const id = kept?.[0] ?? over;
    if (!id) throw new Error(translate(WHY.nothing));
    usePhotoStore.getState().keep(photoId, (now) => {
      if (!now.groups[element.root]) return null;
      return nothingSeen(
        now,
        linkedToLibrary(now, element.root, { id, was: file, by: 1 }),
      );
    });
    return { id, name: called };
  } finally {
    forgetAssets([picture]);
  }
}

/** A document that differs only in what it says of where things came from, as an edit. */
const nothingSeen = (now: Photo, made: PhotoDocument): Edit => ({
  label: 'Keep in the library',
  steps: now.steps,
  groups: made.groups,
  selection: now.selection,
  library: made.library ?? {},
  result: undefined,
});

/**
 * A layer of the library put on a photo, where it was on its own or its
 * middle at `at` (0–1), as one undo; its layer's id. Null when it is there
 * no more.
 */
export async function placeFromLibrary(
  photoId: string,
  id: string,
  at?: { x: number; y: number },
): Promise<string | null> {
  const { items, assets = {} } = await sharedLibraryItems([id]);
  const kept = items.elements?.[0];
  const file = kept && assets[kept.style.file];
  const element = file && readElement(await file.text());
  if (!element) return null;
  const { picture = '', file: was } = kept.style;
  const { [picture]: _seen, ...drawn } = assets;
  const { edit } = usePhotoStore.getState();
  return (
    edit(photoId, (photo) => ({
      ...placeElement(
        photo,
        called(element, kept.name),
        { id, was },
        layerFrame(photo),
        at,
      ),
      assets: drawn,
    })) ?? null
  );
}

/** An element by the name its item has: what it is renamed to in the library is the layer's name. */
const called = (element: Element, name: string): Element => ({
  ...element,
  groups: {
    ...element.groups,
    [element.root]: { ...element.groups[element.root], name },
  },
});

const read = async (file: Blob | null | undefined) =>
  file ? readElement(await file.text()) : null;

/** What of a photo the library has made anew, and whether following it undoes something done here. */
export async function libraryNews(photoId: string): Promise<LibraryUpdate[]> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return [];
  const entries =
    useSharedLibrary.getState().entries ?? (await sharedLibrary());
  const updates = libraryUpdates(photo, entries);
  return Promise.all(
    updates.map(async (update) => {
      if (update.kind !== 'elements') return update;
      const { was = '' } = photo.groups[update.own]?.from ?? {};
      const old = await read(assetBlob(was));
      const edited =
        !old || elementEdited(photo, update.own, old, layerFrame(photo));
      return edited ? { ...update, edited } : update;
    }),
  );
}

/** Whatever of a photo follows the library, read and ready: an edit of the photo as it is by then. */
export async function following(
  photoId: string,
  updates: readonly LibraryUpdate[],
): Promise<(photo: Photo) => Edit<string[]> | null> {
  const photo = freshPhoto(photoId);
  const { items, ...files } = await sharedLibraryItems(
    updates.map(({ id }) => id),
  );
  const elements: Record<string, Element> = {};
  for (const { kind, own, mark, name } of updates) {
    if (kind !== 'elements') continue;
    const { was = '' } = photo.groups[own]?.from ?? {};
    const [old, next] = [
      await read(assetBlob(was)),
      await read(files.assets?.[mark]),
    ];
    if (old) elements[was] = old;
    if (next) elements[mark] = called(next, name);
  }
  return (now) =>
    followLibrary(now, updates, { items, files, elements }, layerFrame(now));
}

/** A photo's made as they are in the library now, as one undo; how many. */
export async function followNow(
  photoId: string,
  updates: readonly LibraryUpdate[],
): Promise<number> {
  const make = await following(photoId, updates);
  return usePhotoStore.getState().edit(photoId, make)?.length ?? 0;
}

/** Left as they are on this photo: not asked again until they are made anew once more. */
export const leaveNow = (photoId: string, updates: readonly LibraryUpdate[]) =>
  usePhotoStore
    .getState()
    .keep(photoId, (now) => nothingSeen(now, leaveLibrary(now, updates)));
