import {
  type FaceBox,
  type FaceRef,
  keepWorks,
  mergePeople,
  nameFaces,
  type PeopleIndex,
  type Person,
  peopleIn,
  putFaces,
  removeFaces,
  removePerson,
  renamePerson,
  unnameFaces,
} from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { changeKeptPeople, loadPeople } from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { findIdentities } from '../../../shared/models';
import { libraryPhotos } from './library';
import { pictureOf } from './picture';

/*
 * Lightroom's People view over the library's photos: their faces found by
 * the models on this device (never sent anywhere), named by the person,
 * the unnamed ones grouped by likeness (doc's people). A photo is its
 * work's id.
 */

/** How big a photo is looked at for faces, on its long side. */
const SCAN_SIDE = 1280;

/** The faces and people, as kept. */
export const photoPeople = (): Promise<PeopleIndex> => loadPeople();

/**
 * Changes the index from what was kept last, in its turn (doc's people
 * edits make the change; null: nothing to change). The index kept, or null.
 */
export const changePhotoPeople = (
  change: (people: PeopleIndex) => PeopleIndex | null,
) => changeKeptPeople(change);

/** Who is in each photo, by its id: their names. */
export async function peopleByPhoto(): Promise<Record<string, string[]>> {
  const index = await loadPeople();
  return Object.fromEntries(
    Object.keys(index.faces).map((work) => [work, peopleIn(index, work)]),
  );
}

/** What was found is kept at first this often, ms: a stop or a crash loses no more. */
const KEEP_MS = 3000;
/** The whole index is written each time: with this many faces, half as often. */
const KEEP_FACES = 1000;

/**
 * Looks for faces in photos (`ids`, all with none) not looked at yet, or
 * again with `again`: each photo's faces kept as it goes, the names of
 * those found where they were kept. Photos gone from the library are
 * forgotten. `onLooked` hears how many are done; `signal` ends it, and the
 * next time goes on from there. The photos looked at, the faces found, and
 * the photos that couldn't be read.
 */
export async function findPeopleInPhotos({
  ids,
  again = false,
  onLooked,
  signal,
}: {
  ids?: readonly string[];
  again?: boolean;
  onLooked?: (done: number, total: number) => void;
  signal?: AbortSignal;
} = {}): Promise<{ scanned: string[]; faces: number; failed: string[] }> {
  const items = await libraryPhotos();
  const before = await loadPeople();
  const wanted = ids && new Set(ids);
  const asked = items.filter(
    ({ id }) =>
      (!wanted || wanted.has(id)) &&
      (again || before.scanned[id] === undefined),
  );
  type Looked = {
    id: string;
    found: Awaited<ReturnType<typeof findIdentities>>;
    at: number;
  };
  let looked: Looked[] = [];
  const scanned: string[] = [];
  const failed: string[] = [];
  let faces = 0;
  let keptAt = performance.now();
  const keep = async () => {
    const now = looked;
    looked = [];
    keptAt = performance.now();
    // What was found goes onto what is kept now: names given meanwhile stay.
    await changeKeptPeople((index) =>
      now.reduce(
        (all, { id, found, at }) => putFaces(all, id, found, at),
        keepWorks(
          index,
          items.map((item) => item.id),
        ),
      ),
    );
  };
  // One is with the face models while the next ones are read.
  await eachOf(asked, renderEngine.glancesAtOnce() + 1, async (item) => {
    if (signal?.aborted) return;
    const picture = await pictureOf(item, SCAN_SIDE).catch(() => null);
    if (!picture) {
      failed.push(item.id);
    } else if (signal?.aborted) {
      picture.close();
      return;
    } else {
      const found = await findIdentities(picture);
      looked.push({ id: item.id, found, at: Date.now() });
      scanned.push(item.id);
      faces += found.length;
    }
    onLooked?.(scanned.length + failed.length, asked.length);
    const often = KEEP_MS * (1 + faces / KEEP_FACES);
    if (performance.now() - keptAt > often) await keep();
  });
  await keep();
  return { scanned, faces, failed };
}

/** How much round a face its picture has, of the face: hair, chin and a little air. */
const ROUND = 1.6;

/**
 * A face as its photo was taken, square, at least `size` pixels a side
 * where the photo has them. Null when the photo can't be read now.
 */
export async function facePicture(
  work: string,
  box: FaceBox,
  size: number,
): Promise<ImageBitmap | null> {
  const across = Math.min(box.width, box.height) * ROUND;
  const picture = await pictureOf(
    { id: work },
    Math.ceil(size / Math.max(across, 0.01)),
  ).catch(() => null);
  if (!picture) return null;
  const { width, height } = picture;
  // The face's longer side, in pixels, kept inside the photo.
  const side = Math.min(
    width,
    height,
    Math.max(box.width * width, box.height * height) * ROUND,
  );
  const place = (middle: number, whole: number) =>
    Math.max(0, Math.min(whole - side, middle * whole - side / 2));
  try {
    return await createImageBitmap(
      picture,
      place(box.x + box.width / 2, width),
      place(box.y + box.height / 2, height),
      side,
      side,
      { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' },
    );
  } finally {
    picture.close();
  }
}

/** Changes the index; false when the change had nothing to change. */
async function changePeople(
  change: (index: PeopleIndex) => PeopleIndex | null,
): Promise<boolean> {
  return (await changeKeptPeople(change)) !== null;
}

/** Names faces; the person they are (made for a new name), or null. */
export async function nameFacesAs(
  faces: readonly FaceRef[],
  name: string,
): Promise<Person | null> {
  let person: Person | null = null;
  await changeKeptPeople((index) => {
    const named = nameFaces(index, faces, name);
    person = named?.person ?? null;
    return named?.index ?? null;
  });
  return person;
}

/** Faces back to unnamed. */
export const unnamePeopleFaces = (faces: readonly FaceRef[]) =>
  changePeople((index) => unnameFaces(index, faces));

/** Faces that are no one's, taken out. */
export const removePeopleFaces = (faces: readonly FaceRef[]) =>
  changePeople((index) => removeFaces(index, faces));

/** A person renamed (to another's name, the two become one). */
export const renamePeoplePerson = (id: string, name: string) =>
  changePeople((index) => renamePerson(index, id, name));

/** People's faces named as another person. */
export const mergePeoplePersons = (from: readonly string[], into: string) =>
  changePeople((index) => mergePeople(index, from, into));

/** A person forgotten: their faces unnamed. */
export const forgetPerson = (id: string) =>
  changePeople((index) => removePerson(index, id));
