import {
  type AnswerTo,
  type Area,
  type AreaAsk,
  type AreaShape,
  answerOf,
  type NamedBox,
  type NamedThing,
  newAreaShape,
  normalizeAreaShape,
  type ObjectTake,
  overlap,
  personIn,
  type Rect,
  type Sampled,
  sameData,
} from '@photo/engine';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, FlowProblem, PhotoPorts, Prepared } from '../flows';
import {
  type AreaChange,
  answerJob,
  areaEdit,
  areaLooks,
  sampledNow,
  selectArea,
} from './area';

/*
 * Selecting what is found in the picture: the subject, the sky, people, a
 * thing, a color, a depth. Three of them keep something of what was found,
 * so a crop leaves them what they are: the answer and the box of a thing
 * pressed on, the box of one person, the color picked. The window's port
 * says it (`answer`), for a hand and for an agent the same. And the values
 * of what was picked last, changed without picking it again.
 */

/** What a pick came to: its edit, the shape with what it keeps, and of a thing pressed on, the answers that differ. */
export type PickMade = Prepared<true> & {
  shape: AreaShape;
  takes?: ObjectTake[];
};

type Found = { shape: AreaShape; takes?: ObjectTake[] };

/** Two boxes over each other by this are of one thing. */
const SAME = 0.5;
/** From left to right, as people are counted. */
const across = (a: Rect, b: Rect) =>
  a.x + a.width / 2 - (b.x + b.width / 2) || a.y - b.y;

/** The shape with what is found of it; null when nothing is there. */
export async function foundIn(
  photo: Pick<PhotoDocument, 'steps' | 'groups'> & { below?: string },
  shape: AreaShape,
  { answer }: Pick<PhotoPorts, 'answer'>,
): Promise<Found | null> {
  const ask = async <Kind extends AreaAsk['kind']>(
    what: Extract<AreaAsk, { kind: Kind }>,
  ) =>
    (await answer(answerJob(photo, what, shape as Sampled))) as AnswerTo<Kind>;
  switch (shape.kind) {
    case 'object': {
      if (!shape.at) return { shape };
      const { answers } = await ask<'object'>({ kind: 'object', at: shape.at });
      const { take, box } = answerOf(answers, shape.take);
      return (
        box && { shape: { ...shape, take, rect: box }, takes: answers.takes }
      );
    }
    case 'named': {
      const { words } = shape;
      const { things, color } = await ask<'named'>({ kind: 'named', words });
      const left = shape.boxes.filter(({ off }) => off);
      const boxes = things
        .map(({ box }) => box)
        .sort(across)
        // Found again, what was left out stays out.
        .map(
          (box): NamedBox =>
            left.some((each) => overlap(each, box) >= SAME)
              ? { ...box, off: true }
              : box,
        );
      if (!boxes.length) return null;
      if (!color || left.length) return { shape: { ...shape, boxes } };
      // Found as things of that name; of the color, by what is in them.
      const right: boolean[] = [];
      for (const at of boxes.keys()) {
        const { is } = await ask<'outline'>({
          kind: 'outline',
          boxes,
          at,
          color,
        });
        right.push(is);
      }
      return {
        shape: {
          ...shape,
          // None of them: then the color is not what tells them apart.
          boxes: right.some(Boolean)
            ? boxes.map((box, at) => (right[at] ? box : { ...box, off: true }))
            : boxes,
        },
      };
    }
    case 'people': {
      if (shape.person === null) return { shape };
      const { people } = await ask<'people'>({ kind: 'people' });
      const who = personIn(people.persons, { ...shape, person: shape.person });
      return who === null
        ? null
        : { shape: { ...shape, person: who, box: people.persons[who].box } };
    }
    case 'color': {
      const { x, y } = shape;
      const { color } = await ask<'color'>({ kind: 'color', x, y });
      return { shape: { ...shape, color } };
    }
    default:
      return { shape };
  }
}

/** The things called so on the picture as it shows (or on the layer `from`), and how sure the model is of each, from left to right. */
export async function thingsCalled(
  photo: PhotoDocument,
  { words, from }: { words: string; from?: string },
  { answer }: Pick<PhotoPorts, 'answer'>,
): Promise<NamedThing[]> {
  const shape = { kind: 'named' as const, words, boxes: [], from };
  const looking = sampledNow<AreaShape>(photo, shape) as Sampled | null;
  if (!looking) return [];
  const { things } = (await answer(
    answerJob(photo, { kind: 'named', words }, looking),
  )) as AnswerTo<'named'>;
  return things.toSorted((a, b) => across(a.box, b.box));
}

/** What a shape looks at, for the guard. */
const looksOf = (photo: PhotoDocument, shape: AreaShape) =>
  areaLooks(photo, {
    parts: [{ op: 'add', shape }],
    feather: 0,
    invert: false,
  }).at;

/**
 * Selects what is found in the picture, in place of the selection or
 * combined with it: `selectArea`, with what the shape keeps of what was
 * found. `empty` when nothing is there; whether a model found any pixel of
 * the rest, its mask tells. Made of a document whose picture looked at is as
 * it was; layers put on it meanwhile are none of it.
 */
export async function pickFlow(
  photo: PhotoDocument,
  shape: AreaShape,
  change: AreaChange,
  ports: Pick<PhotoPorts, 'answer'>,
): Promise<PickMade | FlowProblem> {
  const looking = sampledNow(photo, newAreaShape(shape));
  if (!looking || !selectArea(photo, looking, change)) {
    return { problem: 'nothing' };
  }
  const made = await foundIn(photo, looking, ports);
  if (!made) return { problem: 'empty' };
  return {
    ...guarded(photo, { also: (now) => looksOf(now, looking) }, (now) =>
      selectArea(now, made.shape, change),
    ),
    ...made,
  };
}

/* ---------- the values of what was picked last ---------- */

/** The last shape of a selection, inside one moved or kept whole too, changed by `change`; null when that leaves it. */
function lastChanged(
  area: Area,
  change: (shape: AreaShape) => AreaShape | null,
): Area | null {
  const last = area.parts.at(-1);
  if (!last) return null;
  const { shape } = last;
  let next: AreaShape | null;
  if (shape.kind === 'area' || shape.kind === 'moved') {
    const inner = lastChanged(shape.area, change);
    next = inner && { ...shape, area: inner };
  } else next = change(shape);
  return (
    next && {
      ...area,
      parts: [...area.parts.slice(0, -1), { ...last, shape: next }],
    }
  );
}

/** What was selected last, as it is in the selection: the values a tool shows and goes on with. */
export function lastPick(area: Area | null | undefined): AreaShape | null {
  let last: AreaShape | null = null;
  if (area) {
    lastChanged(area, (shape) => {
      last = shape;
      return null;
    });
  }
  return last;
}

/** The values a pick has that can be changed after it. */
const VALUES: Partial<Record<AreaShape['kind'], readonly string[]>> = {
  color: ['tolerance', 'contiguous'],
  range: ['fuzziness', 'low', 'high'],
  people: ['parts'],
  depth: ['near', 'far', 'feather'],
  focus: ['range'],
  named: ['boxes'],
};

/** Whether a shape is one whose values can be changed once it is picked. */
export const hasPickValues = (shape: AreaShape | null): boolean =>
  !!shape && shape.kind in VALUES;

/**
 * Changes values of what was selected last (`lastPick`): it alone, on the
 * picture it was picked on, with what it was added to or taken from, the
 * soft edge and the inversion as they are. One after another is one undo.
 * Null when it has none of them, or they are so already.
 */
export function changePick(
  photo: PhotoDocument,
  values: Record<string, unknown>,
): Edit<true> | null {
  return pickEdit(photo, (shape) => {
    const own = VALUES[shape.kind] ?? [];
    if (!Object.keys(values).every((key) => own.includes(key))) return null;
    return normalizeAreaShape({ ...shape, ...values });
  });
}

function pickEdit(
  photo: PhotoDocument,
  change: (shape: AreaShape) => AreaShape | null,
): Edit<true> | null {
  const area = photo.area && lastChanged(photo.area, change);
  if (!area || sameData(area, photo.area)) return null;
  return { ...areaEdit(photo, 'Change selection', area), key: 'area:values' };
}

/** Takes another of the model's answers of the thing pressed on last: a part of it, all of it, or between. */
export async function retakeFlow(
  photo: PhotoDocument,
  take: ObjectTake,
  ports: Pick<PhotoPorts, 'answer'>,
): Promise<Flow<true>> {
  const last = lastPick(photo.area);
  if (last?.kind !== 'object' || !last.at) return { problem: 'nothing' };
  const made = await foundIn(photo, { ...last, take }, ports);
  if (!made) return { problem: 'empty' };
  return guarded(
    photo,
    { also: (now) => [lastPick(now.area), looksOf(now, last)] },
    (now) => pickEdit(now, () => made.shape),
  );
}
