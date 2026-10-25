import {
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

import { changeKeptPeople, loadPeople } from '../../../entities/work';
import { findIdentities } from '../../../shared/models';
import { libraryPhotos } from './library';
import { pictureOf } from './picture';

/*
 * Lightroom's People view over the library's photos: their faces found by
 * the models on this device (never sent anywhere), named by the person,
 * the unnamed ones grouped by likeness (doc's people). A photo is its
 * work's id. No screen offers it yet; the agent's tools call these.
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

/**
 * Looks for faces in photos (`ids`, all with none) not looked at yet, or
 * again with `again`: each photo's faces kept, the names of those found
 * where they were kept. Photos gone from the library are forgotten. The
 * photos looked at, the faces found, and the photos that couldn't be read.
 */
export async function findPeopleInPhotos({
  ids,
  again = false,
}: {
  ids?: readonly string[];
  again?: boolean;
} = {}): Promise<{ scanned: string[]; faces: number; failed: string[] }> {
  const items = await libraryPhotos();
  const before = await loadPeople();
  const looked: [string, Awaited<ReturnType<typeof findIdentities>>, number][] =
    [];
  const scanned: string[] = [];
  const failed: string[] = [];
  let faces = 0;
  for (const item of items) {
    if (ids && !ids.includes(item.id)) continue;
    if (!again && before.scanned[item.id] !== undefined) continue;
    const picture = await pictureOf(item, SCAN_SIDE).catch(() => null);
    if (!picture) {
      failed.push(item.id);
      continue;
    }
    const found = await findIdentities(picture);
    looked.push([item.id, found, Date.now()]);
    scanned.push(item.id);
    faces += found.length;
  }
  // What was found goes onto what is kept now: names given meanwhile stay.
  await changeKeptPeople((now) => {
    let index = keepWorks(
      now,
      items.map((item) => item.id),
    );
    for (const [id, found, at] of looked) {
      index = putFaces(index, id, found, at);
    }
    return index;
  });
  return { scanned, faces, failed };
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
