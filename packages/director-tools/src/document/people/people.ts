// Lightroom's People view as a tool: faces found in the photos by the
// models on the device, named by the agent or the person, the unnamed ones
// in groups of look-alikes with who they may be. Not an edit of a photo:
// done at once.

import {
  type JsonObject,
  jsonResult,
  type Tool,
  tool,
} from '@photo/director-mcp';
import {
  type FaceBox,
  type FaceRef,
  mergePeople,
  nameFaces,
  type PeopleIndex,
  peopleList,
  removeFaces,
  removePerson,
  renamePerson,
  unnamedGroups,
  unnameFaces,
} from '@photo/doc';
import { z } from 'zod';

import type { Library } from '../deps';

const round = (value: number) => Math.round(value * 1000) / 1000;
const boxOut = (box: FaceBox) => [
  round(box.x),
  round(box.y),
  round(box.width),
  round(box.height),
];

/** Who is known, and the unnamed faces grouped, short. */
function peopleOut(index: PeopleIndex): JsonObject {
  return {
    people: peopleList(index).map(({ person, works, faces }) => ({
      personId: person.id,
      name: person.name,
      workIds: works,
      faces,
    })),
    unnamed: unnamedGroups(index).map((group) => ({
      faces: group.faces.map((face) => ({
        workId: face.work,
        faceId: face.face,
        box: boxOut(face.box),
      })),
      ...(group.suggested
        ? {
            suggested: {
              personId: group.suggested.id,
              name: group.suggested.name,
            },
          }
        : {}),
    })),
    looked: Object.keys(index.scanned).length,
  };
}

/** A photo's faces and who each is. */
function photoOut(index: PeopleIndex, work: string): JsonObject {
  const names = new Map(index.people.map((each) => [each.id, each.name]));
  return {
    workId: work,
    looked: index.scanned[work] !== undefined,
    faces: (index.faces[work] ?? []).map((face) => ({
      faceId: face.id,
      box: boxOut(face.box),
      ...(face.person ? { name: names.get(face.person) ?? null } : {}),
    })),
  };
}

const Face = z.object({
  workId: z.string().min(1),
  faceId: z.string().min(1),
});

export function peopleTools(deps: Library): Tool[] {
  return [
    tool({
      name: 'people',
      title: 'People',
      description:
        'Lightroom’s People view: faces found on this device and who they are. "list" (people with their workIds; unnamed faces in look-alike groups, each with who it may be: suggested); "photo" a workId’s faces; "find" looks for faces in workIds (again), or with null in every photo not looked at yet; "name" faces as `name` (a new name makes a person; confirm a suggestion by naming); "unname", "remove" (not a face) faces; "rename" a personId; "merge" personIds into the first; "forget" a personId. list_recent’s filter `people` finds photos by who is in them. Changing needs Propose or Auto; done at once.',
      scope: 'read',
      readOnly: false,
      input: z
        .object({
          action: z.enum([
            'list',
            'photo',
            'find',
            'name',
            'unname',
            'remove',
            'rename',
            'merge',
            'forget',
          ]),
          workIds: z
            .array(z.string().min(1))
            .nullable()
            .describe('find: photos (null: all); photo: one.'),
          faces: z.array(Face).nullable(),
          name: z.string().nullable(),
          personIds: z
            .array(z.string().min(1))
            .nullable()
            .describe('rename, forget: one; merge: into the first.'),
        })
        .describe('The action and what it needs.'),
      run: async ({ action, workIds, faces, name, personIds }, context) => {
        if (action === 'list') {
          return jsonResult(peopleOut(await deps.peopleIndex(context)));
        }
        if (action === 'photo') {
          const work = workIds?.[0];
          if (!work) throw new Error('photo takes a workId.');
          return jsonResult(photoOut(await deps.peopleIndex(context), work));
        }
        if (!context.caller.scopes.includes('propose')) {
          throw new Error(
            `Not allowed: ${action} needs permission to propose changes (Propose or Auto), which this connection does not have.`,
          );
        }
        if (action === 'find') {
          const found = await deps.scanPeople(
            context,
            workIds,
            Boolean(workIds),
          );
          return jsonResult({
            ...found,
            ...peopleOut(await deps.peopleIndex(context)),
          });
        }
        const refs: FaceRef[] = (faces ?? []).map((face) => ({
          work: face.workId,
          face: face.faceId,
        }));
        const person = personIds?.[0] ?? '';
        let named: { personId: string; name: string } | null = null;
        const next = await deps.changePeopleIndex(context, (now) => {
          let changed: PeopleIndex | null = null;
          switch (action) {
            case 'name': {
              const done = nameFaces(now, refs, name ?? '');
              if (done) {
                changed = done.index;
                named = { personId: done.person.id, name: done.person.name };
              }
              break;
            }
            case 'unname':
              changed = unnameFaces(now, refs);
              break;
            case 'remove':
              changed = removeFaces(now, refs);
              break;
            case 'rename':
              changed = renamePerson(now, person, name ?? '');
              break;
            case 'merge':
              changed = mergePeople(now, personIds?.slice(1) ?? [], person);
              break;
            case 'forget':
              changed = removePerson(now, person);
              break;
          }
          if (!changed) {
            throw new Error(
              `Nothing to ${action}: give faces (workId and faceId from "list" or "photo"), a name, or personIds that are there.`,
            );
          }
          return changed;
        });
        return jsonResult({
          ...(named ?? {}),
          ...peopleOut(next ?? (await deps.peopleIndex(context))),
        });
      },
    }),
  ];
}
