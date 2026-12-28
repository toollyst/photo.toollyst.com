import type { FaceRef, PeopleIndex, Person, TaggedFace } from '@photo/doc';
import {
  changePhotoPeople,
  forgetPerson,
  nameFacesAs,
  removePeopleFaces,
  renamePeoplePerson,
  translate,
  unnamePeopleFaces,
  usePeopleStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { noticeName } from '../../../shared/lib/narrow';
import { kept } from '../../../shared/model/marks';

/*
 * Who the faces are, as the person says: always by a name written or
 * pressed for the faces shown. Faces said to be someone go to that person;
 * groups are never put onto one another. Each change has an Undo.
 */

function tell(title: string, undo: () => unknown) {
  const notice = toast.add({
    type: 'success',
    title,
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        toast.close(notice);
        void undo();
      },
    },
  });
}

/** Says who faces are. */
export const sayWho = (faces: readonly FaceRef[], name: string) =>
  kept(
    nameFacesAs(faces, name).then((person) => {
      if (!person) return;
      const who = noticeName(person.name);
      tell(
        faces.length === 1
          ? translate('1 face is {name}', { name: who })
          : translate('{count} faces are {name}', {
              count: faces.length,
              name: who,
            }),
        () => {
          const isNew = facesOf(person.id).length === faces.length;
          return kept(
            isNew ? forgetPerson(person.id) : unnamePeopleFaces(faces),
          );
        },
      );
    }),
  );

const now = (): PeopleIndex | null => usePeopleStore.getState().people;

/** A person's faces, by the photos they are in. */
export const facesOf = (
  person: string,
  index = now(),
): (FaceRef & Pick<TaggedFace, 'box'>)[] =>
  Object.entries(index?.faces ?? {}).flatMap(([work, faces]) =>
    faces.flatMap((face) =>
      face.person === person ? [{ work, face: face.id, box: face.box }] : [],
    ),
  );

/** These faces are not the person they were said to be. */
export const notThem = (faces: readonly FaceRef[], person: Person) =>
  kept(
    unnamePeopleFaces(faces).then(() =>
      tell(
        faces.length === 1
          ? translate('1 face is no longer {name}', {
              name: noticeName(person.name),
            })
          : translate('{count} faces are no longer {name}', {
              count: faces.length,
              name: noticeName(person.name),
            }),
        () => kept(nameFacesAs(faces, person.name)),
      ),
    ),
  );

/** These are no one: a statue, a pattern, a stranger in the crowd. */
export function noOne(refs: readonly FaceRef[]) {
  const gone = new Set(refs.map(({ work, face }) => `${work}\n${face}`));
  const before = Object.entries(now()?.faces ?? {}).flatMap(([work, faces]) => {
    const theirs = faces.filter((face) => gone.has(`${work}\n${face.id}`));
    return theirs.length ? [[work, theirs] as const] : [];
  });
  return kept(
    removePeopleFaces(refs).then(() =>
      tell(
        refs.length === 1
          ? translate('1 face is left out')
          : translate('{count} faces are left out', { count: refs.length }),
        () => kept(changePhotoPeople((index) => putBack(index, before))),
      ),
    ),
  );
}

/** The index with faces taken out of it back in their photos. */
function putBack(
  index: PeopleIndex,
  before: readonly (readonly [string, readonly TaggedFace[]])[],
): PeopleIndex {
  const faces = { ...index.faces };
  for (const [work, gone] of before) {
    const here = faces[work] ?? [];
    const has = new Set(here.map(({ id }) => id));
    faces[work] = [...here, ...gone.filter(({ id }) => !has.has(id))];
  }
  return { ...index, faces };
}

/** A person by another name; one another has makes them one person. */
export const renameThem = (person: Person, name: string) =>
  kept(renamePeoplePerson(person.id, name));

/** Forgets a name: their faces are no one's yet again. */
export function forgetThem(person: Person) {
  const faces = facesOf(person.id);
  return kept(
    forgetPerson(person.id).then(() =>
      tell(
        translate('{name} is forgotten', { name: noticeName(person.name) }),
        () => kept(nameFacesAs(faces, person.name)),
      ),
    ),
  );
}
