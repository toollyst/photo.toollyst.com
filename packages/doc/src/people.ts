import { faceSimilarity, SAME_PERSON, unitVector } from '@photo/engine';

/*
 * Lightroom's People view: the faces found in the photos (by work id, each
 * its box and the face recognition model's vector), who each is once named,
 * the unnamed ones grouped by likeness with the person they most look like,
 * and who is in a photo for finding it. Kept by the editor beside the
 * collections (never the person's files); the vectors stay on the device.
 * Pure.
 */

export type FaceBox = { x: number; y: number; width: number; height: number };

/** A face found in a photo: its box (0–1 of the photo), its vector, who it is once named. */
export type TaggedFace = {
  id: string;
  box: FaceBox;
  vector: number[];
  /** The person it is (`Person.id`); left out while unnamed. */
  person?: string;
};

export type Person = { id: string; name: string };

export type PeopleIndex = {
  people: Person[];
  /** Each photo's faces, by work id; a photo looked at with none has []. */
  faces: Record<string, TaggedFace[]>;
  /** When each photo was last looked at (ms), to look again once it changes. */
  scanned: Record<string, number>;
};

export const NO_PEOPLE: PeopleIndex = { people: [], faces: {}, scanned: {} };

/** A face, by its photo and its id there. */
export type FaceRef = { work: string; face: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A person's name, as long as given (Lightroom has no limit; RT-139, was 80). */
const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim();

function readBox(raw: unknown): FaceBox | null {
  if (!isObject(raw)) return null;
  const { x, y, width, height } = raw;
  return finite(x) && finite(y) && finite(width) && finite(height)
    ? { x, y, width, height }
    : null;
}

/** The index as kept, read back: what is damaged is left out. */
export function readPeople(raw: unknown): PeopleIndex {
  if (!isObject(raw)) return NO_PEOPLE;
  const people: Person[] = [];
  const ids = new Set<string>();
  for (const each of Array.isArray(raw.people) ? raw.people : []) {
    if (!isObject(each) || typeof each.id !== 'string' || !each.id) continue;
    const name = typeof each.name === 'string' ? cleanName(each.name) : '';
    if (!name || ids.has(each.id)) continue;
    ids.add(each.id);
    people.push({ id: each.id, name });
  }
  const faces: Record<string, TaggedFace[]> = {};
  if (isObject(raw.faces)) {
    for (const [work, list] of Object.entries(raw.faces)) {
      if (!Array.isArray(list)) continue;
      faces[work] = list.flatMap((each): TaggedFace[] => {
        if (!isObject(each) || typeof each.id !== 'string') return [];
        const box = readBox(each.box);
        const vector = Array.isArray(each.vector)
          ? each.vector.filter(finite)
          : [];
        if (!box || !vector.length) return [];
        const person =
          typeof each.person === 'string' && ids.has(each.person)
            ? each.person
            : undefined;
        return [{ id: each.id, box, vector, ...(person ? { person } : {}) }];
      });
    }
  }
  const scanned: Record<string, number> = {};
  if (isObject(raw.scanned)) {
    for (const [work, at] of Object.entries(raw.scanned)) {
      if (finite(at)) scanned[work] = at;
    }
  }
  return { people, faces, scanned };
}

/** How much two boxes overlap: their shared area over their joined area. */
function overlap(a: FaceBox, b: FaceBox): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const shared = w * h;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

/**
 * A photo looked at (again) at `at`: its faces now these. A face where a
 * named one was before (overlapping it, and alike) keeps its id and name.
 */
export function putFaces(
  index: PeopleIndex,
  work: string,
  found: readonly { box: FaceBox; vector: readonly number[] }[],
  at: number,
): PeopleIndex {
  const before = [...(index.faces[work] ?? [])];
  const faces = found.map((face): TaggedFace => {
    const best = before
      .map((old, i) => ({
        i,
        score: overlap(old.box, face.box),
        alike: faceSimilarity(old.vector, face.vector),
      }))
      .filter((each) => each.score >= 0.3 && each.alike >= SAME_PERSON)
      .sort((a, b) => b.score - a.score)[0];
    const kept = best ? before.splice(best.i, 1)[0] : null;
    return {
      id: kept?.id ?? crypto.randomUUID(),
      box: face.box,
      vector: [...face.vector],
      ...(kept?.person ? { person: kept.person } : {}),
    };
  });
  return {
    ...index,
    faces: { ...index.faces, [work]: faces },
    scanned: { ...index.scanned, [work]: at },
  };
}

/** The index without the photos not in `kept` (removed works). */
export function keepWorks(
  index: PeopleIndex,
  kept: Iterable<string>,
): PeopleIndex {
  const ids = new Set(kept);
  const pick = <T>(record: Record<string, T>) =>
    Object.fromEntries(
      Object.entries(record).filter(([work]) => ids.has(work)),
    );
  return { ...index, faces: pick(index.faces), scanned: pick(index.scanned) };
}

/** Every face with its photo, in the order kept. */
function everyFace(index: PeopleIndex) {
  return Object.entries(index.faces).flatMap(([work, faces]) =>
    faces.map((face) => ({ work, face })),
  );
}

/** How much a vector looks like a person: the most alike of their named faces. */
function likeness(index: PeopleIndex, person: string, vector: number[]) {
  let best = -1;
  for (const { face } of everyFace(index)) {
    if (face.person === person) {
      best = Math.max(best, faceSimilarity(face.vector, vector));
    }
  }
  return best;
}

/** The named person a face looks most like, if alike enough (Lightroom's suggestion). */
export function suggestedPerson(
  index: PeopleIndex,
  vector: number[],
): Person | null {
  let found: Person | null = null;
  let best = SAME_PERSON;
  for (const person of index.people) {
    const score = likeness(index, person.id, vector);
    if (score >= best) {
      best = score;
      found = person;
    }
  }
  return found;
}

/** A group of unnamed faces that look like one person, and who they may be. */
export type UnnamedGroup = {
  faces: (FaceRef & { box: FaceBox })[];
  suggested: Person | null;
};

/**
 * The unnamed faces in groups of look-alikes (Lightroom's Unnamed People
 * stacks): each joins the group it is most alike on average, if alike
 * enough, else starts one; the biggest first. Each says who it may be.
 */
export function unnamedGroups(index: PeopleIndex): UnnamedGroup[] {
  const groups: {
    members: { work: string; face: TaggedFace }[];
  }[] = [];
  for (const each of everyFace(index)) {
    if (each.face.person) continue;
    let best: (typeof groups)[number] | null = null;
    let score = SAME_PERSON;
    for (const group of groups) {
      const mean =
        group.members.reduce(
          (sum, member) =>
            sum + faceSimilarity(member.face.vector, each.face.vector),
          0,
        ) / group.members.length;
      if (mean >= score) {
        score = mean;
        best = group;
      }
    }
    if (best) best.members.push(each);
    else groups.push({ members: [each] });
  }
  return groups
    .map((group) => {
      const sum = new Array(group.members[0].face.vector.length).fill(0);
      for (const { face } of group.members) {
        face.vector.forEach((value, i) => {
          sum[i] += value;
        });
      }
      return {
        faces: group.members.map(({ work, face }) => ({
          work,
          face: face.id,
          box: face.box,
        })),
        suggested: suggestedPerson(index, unitVector(sum)),
      };
    })
    .sort((a, b) => b.faces.length - a.faces.length);
}

/** The faces given changed by `change`; null when none of them is there. */
function changeFaces(
  index: PeopleIndex,
  refs: readonly FaceRef[],
  change: (face: TaggedFace) => TaggedFace | null,
): PeopleIndex | null {
  const wanted = new Set(refs.map((ref) => `${ref.work}\n${ref.face}`));
  let touched = false;
  const faces: Record<string, TaggedFace[]> = {};
  for (const [work, list] of Object.entries(index.faces)) {
    faces[work] = list.flatMap((face) => {
      if (!wanted.has(`${work}\n${face.id}`)) return [face];
      touched = true;
      const next = change(face);
      return next ? [next] : [];
    });
  }
  return touched ? { ...index, faces } : null;
}

/** The person named `name` (ignoring case), made when there is none. */
function personNamed(
  index: PeopleIndex,
  name: string,
): { index: PeopleIndex; person: Person } | null {
  const clean = cleanName(name);
  if (!clean) return null;
  const known = index.people.find(
    (person) => person.name.toLowerCase() === clean.toLowerCase(),
  );
  if (known) return { index, person: known };
  const person = { id: crypto.randomUUID(), name: clean };
  return { index: { ...index, people: [...index.people, person] }, person };
}

/**
 * Names faces (Lightroom's typing a name under a face, or confirming a
 * suggestion): who they are, a person made for a new name. Null when the
 * name is empty or none of the faces is there.
 */
export function nameFaces(
  index: PeopleIndex,
  refs: readonly FaceRef[],
  name: string,
): { index: PeopleIndex; person: Person } | null {
  const named = personNamed(index, name);
  if (!named) return null;
  const changed = changeFaces(named.index, refs, (face) => ({
    ...face,
    person: named.person.id,
  }));
  return changed ? { index: changed, person: named.person } : null;
}

/** Faces back to unnamed. */
export const unnameFaces = (index: PeopleIndex, refs: readonly FaceRef[]) =>
  changeFaces(index, refs, ({ person: _person, ...face }) => face);

/** Faces that are none (a face found in a pattern, a statue): taken out. */
export const removeFaces = (index: PeopleIndex, refs: readonly FaceRef[]) =>
  changeFaces(index, refs, () => null);

/** People's faces named as another person (Lightroom's merge), the others gone. */
export function mergePeople(
  index: PeopleIndex,
  from: readonly string[],
  into: string,
): PeopleIndex | null {
  if (!index.people.some((person) => person.id === into)) return null;
  const gone = new Set(from.filter((id) => id !== into));
  if (!index.people.some((person) => gone.has(person.id))) return null;
  const faces = Object.fromEntries(
    Object.entries(index.faces).map(([work, list]) => [
      work,
      list.map((face) =>
        face.person && gone.has(face.person) ? { ...face, person: into } : face,
      ),
    ]),
  );
  return {
    ...index,
    people: index.people.filter((person) => !gone.has(person.id)),
    faces,
  };
}

/** A person renamed; to a name another has, the two become one. */
export function renamePerson(
  index: PeopleIndex,
  id: string,
  name: string,
): PeopleIndex | null {
  const clean = cleanName(name);
  const person = index.people.find((each) => each.id === id);
  if (!clean || !person || person.name === clean) return null;
  const other = index.people.find(
    (each) => each.id !== id && each.name.toLowerCase() === clean.toLowerCase(),
  );
  if (other) return mergePeople(index, [id], other.id);
  return {
    ...index,
    people: index.people.map((each) =>
      each.id === id ? { ...each, name: clean } : each,
    ),
  };
}

/** A person gone: their faces unnamed. */
export function removePerson(
  index: PeopleIndex,
  id: string,
): PeopleIndex | null {
  if (!index.people.some((person) => person.id === id)) return null;
  return {
    people: index.people.filter((person) => person.id !== id),
    faces: Object.fromEntries(
      Object.entries(index.faces).map(([work, list]) => [
        work,
        list.map(({ person, ...face }) =>
          person === id ? face : { ...face, ...(person ? { person } : {}) },
        ),
      ]),
    ),
    scanned: index.scanned,
  };
}

/** The names of who is in a photo, each once, in the order named. */
export function peopleIn(index: PeopleIndex, work: string): string[] {
  const ids = new Set(
    (index.faces[work] ?? []).flatMap((face) =>
      face.person ? [face.person] : [],
    ),
  );
  return index.people
    .filter((person) => ids.has(person.id))
    .map((person) => person.name);
}

/** Each person and the photos they are in. */
export function peopleList(
  index: PeopleIndex,
): { person: Person; works: string[]; faces: number }[] {
  return index.people.map((person) => {
    const works: string[] = [];
    let faces = 0;
    for (const [work, list] of Object.entries(index.faces)) {
      const theirs = list.filter((face) => face.person === person.id).length;
      if (theirs) works.push(work);
      faces += theirs;
    }
    return { person, works, faces };
  });
}
