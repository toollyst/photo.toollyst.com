import type { PeopleIndex, Person, TaggedFace } from '../photo/people';
import {
  type Collection,
  isHand,
  isSet,
  isSmart,
  readCollections,
} from './collections';
import { type KeywordEntry, keywordEntry, readKeywordList } from './keywords';
import { uniqueKeywords } from './library';
import { type PhotoStack, readStacks, stackOf } from './stacks';

/*
 * A library put in another (Lightroom's Export as Catalog and Import from
 * Another Catalog): what is about the photos (collections, stacks,
 * keywords, people), the part of it about some of them, and one library's
 * joined to another's, nothing of either lost. Pure: the editor carries
 * the photos themselves.
 */

/** What a library says about its photos, beside each one's own. */
export type LibraryLists = {
  collections: readonly Collection[];
  stacks: readonly PhotoStack[];
  keywords: readonly KeywordEntry[];
  people: PeopleIndex;
};

/** Which photo each of another library's is here: a photo that didn't come is not in it. */
export type WorksHere = ReadonlyMap<string, string>;

/** What of the lists is about these photos: the collections that have one, with the sets they are in, and every keyword. */
export function listsOf(
  { collections, stacks, keywords, people }: LibraryLists,
  works: ReadonlySet<string>,
): LibraryLists {
  const own = collections.flatMap((each): Collection[] => {
    if (!isHand(each)) return [];
    const its = each.works.filter((id) => works.has(id));
    return its.length ? [{ ...each, works: its }] : [];
  });
  const sets = new Map(
    collections.filter(isSet).map((each) => [each.id, each]),
  );
  const held = new Set<string>();
  for (const { in: inside } of own) {
    let up = inside === undefined ? undefined : sets.get(inside);
    while (up && !held.has(up.id)) {
      held.add(up.id);
      up = up.in === undefined ? undefined : sets.get(up.in);
    }
  }
  const kept = new Map(own.map((each) => [each.id, each]));
  const faces = ofWorks(people.faces, works);
  const named = new Set(
    Object.values(faces).flatMap((all) =>
      all.flatMap(({ person }) => person ?? []),
    ),
  );
  return {
    collections: collections.flatMap(
      (each) => kept.get(each.id) ?? (held.has(each.id) ? each : []),
    ),
    stacks: readStacks(
      stacks.map((each) => ({
        ...each,
        works: each.works.filter((id) => works.has(id)),
      })),
    ),
    keywords,
    people: {
      people: people.people.filter(({ id }) => named.has(id)),
      faces,
      scanned: ofWorks(people.scanned, works),
    },
  };
}

const ofWorks = <T>(
  all: Readonly<Record<string, T>>,
  works: ReadonlySet<string>,
): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter(([id]) => works.has(id)));

const sameWord = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** An id no one here has: its own, when it is free. */
const freeId = (id: string, used: { has(id: string): boolean }) =>
  used.has(id) ? crypto.randomUUID() : id;

/**
 * The collections of both. One that is here already (the same one, or one
 * of its kind and name in the same set) takes the other's photos after its
 * own; the rest come in as they are, in their sets.
 */
export function joinCollections(
  have: readonly Collection[],
  come: readonly Collection[],
  here: WorksHere,
): Collection[] {
  const all = new Map(have.map((each) => [each.id, each]));
  const byId = new Map(come.map((each) => [each.id, each]));
  /** Which one here each of theirs is. */
  const is = new Map<string, string>();
  const bring = (each: Collection): string => {
    const known = is.get(each.id);
    if (known !== undefined) return known;
    const above = each.in === undefined ? undefined : byId.get(each.in);
    const { in: _, ...bare } = each;
    const into = above && isSet(above) ? bring(above) : undefined;
    const isLike = (other: Collection) =>
      isHand(each)
        ? isHand(other)
        : isSet(each)
          ? isSet(other)
          : isSmart(each) &&
            isSmart(other) &&
            JSON.stringify(each.smart) === JSON.stringify(other.smart);
    const same = all.get(each.id);
    const found =
      same && isLike(same)
        ? same
        : [...all.values()].find(
            (other) =>
              isLike(other) &&
              sameWord(other.name, each.name) &&
              other.in === into,
          );
    const works = isHand(each)
      ? each.works.flatMap((id) => here.get(id) ?? [])
      : [];
    const id = found?.id ?? freeId(each.id, all);
    is.set(each.id, id);
    if (!found) {
      all.set(id, {
        ...bare,
        id,
        ...(into === undefined ? {} : { in: into }),
        ...(isHand(each) ? { works: [...new Set(works)] } : {}),
      } as Collection);
    } else if (isHand(found)) {
      all.set(id, {
        ...found,
        works: [...new Set([...found.works, ...works])],
      });
    }
    return id;
  };
  for (const each of come) bring(each);
  return readCollections([...all.values()]);
}

/**
 * The stacks of both. One with a photo of a stack here joins it; a photo
 * stays in the stack it is in here.
 */
export function joinStacks(
  have: readonly PhotoStack[],
  come: readonly PhotoStack[],
  here: WorksHere,
): PhotoStack[] {
  let all = [...have];
  for (const { id, works, expanded } of come) {
    const its = [...new Set(works.flatMap((work) => here.get(work) ?? []))];
    const into = its.map((work) => stackOf(all, work)).find(Boolean);
    const free = its.filter((work) => !stackOf(all, work));
    if (into) {
      all = all.map((each) =>
        each === into ? { ...each, works: [...each.works, ...free] } : each,
      );
    } else if (free.length > 1) {
      all.push({
        id: freeId(id, new Set(all.map((each) => each.id))),
        works: free,
        ...(expanded ? { expanded } : {}),
      });
    }
  }
  return all;
}

/** The Keyword Lists of both: a keyword here stays where it is, with the other's synonyms too. */
export function joinKeywords(
  have: readonly KeywordEntry[],
  come: readonly KeywordEntry[],
): KeywordEntry[] {
  const more = new Map<KeywordEntry, KeywordEntry>();
  const added: KeywordEntry[] = [];
  for (const each of come) {
    const mine = keywordEntry(have, each.name);
    if (!mine) {
      added.push(each);
      continue;
    }
    const synonyms = uniqueKeywords([
      ...(mine.synonyms ?? []),
      ...(each.synonyms ?? []),
    ]);
    const parent = mine.parent ?? each.parent;
    more.set(mine, {
      ...mine,
      ...(parent ? { parent } : {}),
      ...(synonyms.length ? { synonyms } : {}),
    });
  }
  return readKeywordList([
    ...have.map((each) => more.get(each) ?? each),
    ...added,
  ]);
}

const middle = ({ box }: TaggedFace) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/** Whether two faces of one photo are the same one: each has the other's middle in it. */
function isSameFace(a: TaggedFace, b: TaggedFace) {
  const has = ({ box }: TaggedFace, { x, y }: { x: number; y: number }) =>
    x >= box.x &&
    x <= box.x + box.width &&
    y >= box.y &&
    y <= box.y + box.height;
  return has(a, middle(b)) && has(b, middle(a));
}

/**
 * The people of both: one named alike is one person. A photo looked at here
 * keeps its faces, and those no one named take the other's names.
 */
export function joinPeople(
  have: PeopleIndex,
  come: PeopleIndex,
  here: WorksHere,
): PeopleIndex {
  const people: Person[] = [...have.people];
  const ids = new Set(people.map((each) => each.id));
  const is = new Map<string, string>();
  for (const { id, name } of come.people) {
    const known =
      people.find((each) => sameWord(each.name, name)) ??
      // The same one, named otherwise since: by the name it has here.
      have.people.find((each) => each.id === id);
    const mine = known?.id ?? freeId(id, ids);
    if (!known) people.push({ id: mine, name });
    ids.add(mine);
    is.set(id, mine);
  }
  const faces = { ...have.faces };
  const scanned = { ...have.scanned };
  for (const [from, all] of Object.entries(come.faces)) {
    const work = here.get(from);
    if (work === undefined) continue;
    const theirs = all.map(({ person, ...face }): TaggedFace => {
      const who = person === undefined ? undefined : is.get(person);
      return who === undefined ? face : { ...face, person: who };
    });
    const mine = faces[work];
    if (!mine) {
      faces[work] = theirs;
      if (come.scanned[from] !== undefined) scanned[work] = come.scanned[from];
      continue;
    }
    const named = mine.map((face) => {
      if (face.person !== undefined) return face;
      const who = theirs.find((each) => isSameFace(each, face))?.person;
      return who === undefined ? face : { ...face, person: who };
    });
    // Faces drawn or found there alone, with a name, are someone too.
    const only = theirs.filter(
      (each) =>
        each.person !== undefined &&
        !mine.some((face) => isSameFace(each, face)),
    );
    faces[work] = [...named, ...only];
  }
  return { people, faces, scanned };
}
