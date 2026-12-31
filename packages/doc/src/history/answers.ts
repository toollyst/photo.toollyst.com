import {
  type Area,
  type AreaShape,
  hashString,
  type ModelAnswer,
  type StepAnswer,
  slotOf,
  stableStringify,
} from '@photo/engine';

import type { PhotoDocument } from '../document';
import { boardPath, isStepOn } from '../read';
import { type Snapshot, snapshotLayers } from './snapshot';
import type { SavedDocument } from './version';

/*
 * What models answered for a photo's steps (a picture drawn, a mask, a
 * depth), by the keys the engine keeps those answers under: seconds to
 * hours of work the app keeps with its own files (a work's folder, a
 * project file), so a photo opened again goes on as it was left, on
 * another device too. This list says which are still used, and for what:
 * for each step of the document, and of each snapshot, those it was last
 * drawn with. Whatever is on no list goes.
 */

/** An answer on a kept list. */
export type ListedAnswer = ModelAnswer & {
  /**
   * The document it is kept with shows the model what it looked at then
   * (`answer-seen.ts`): it is taken as it is when that opens, whatever its
   * pixels are there. With the other photos it saw, by id, each with when
   * it became what it was then.
   */
  now?: Readonly<Record<string, number>>;
};

/** A step's answers as kept. `full` and `copy` alone are what the first lists had: the noise model's, known by their pixels. */
export type StepListed = {
  full?: string;
  copy?: string;
  more?: readonly ListedAnswer[];
};

/** By step id. */
export type StepAnswers = Readonly<Record<string, StepListed>>;

export type PhotoAnswers = {
  /** The document's as it is now. */
  document: StepAnswers;
  /** Each snapshot's, by its id. */
  snapshots: Readonly<Record<string, StepAnswers>>;
  /**
   * What was found for no layer: for the selection, the saved ones, and to
   * be put in masks, the last found last. Known by their pixels, so a value
   * changed of one, or a shape added to it, asks no model again.
   */
  asked?: readonly ModelAnswer[];
};

export const NO_ANSWERS: PhotoAnswers = { document: {}, snapshots: {} };

/** An answer of a list, with its step. */
export type ListedFor = ListedAnswer & { step: string };

/** The kind whose answers the first lists had. */
const FIRST_KIND = 'denoise';

/** Whether it came from a first list, which says nothing of what it is of. */
const isBare = ({ on }: ModelAnswer) => on[0] === 0;

/** The answers as a list keeps them, by step. */
export function listed(answers: readonly ListedFor[]): StepAnswers {
  const list: Record<string, StepListed> = {};
  for (const { step, ...answer } of answers) {
    const now = list[step] ?? {};
    list[step] = {
      ...now,
      ...(answer.ask === FIRST_KIND ? { [answer.size]: answer.key } : {}),
      ...(isBare(answer) ? {} : { more: [...(now.more ?? []), answer] }),
    };
  }
  return list;
}

/** Every answer of a list, with its step. */
export const answersOn = (list: StepAnswers): ListedFor[] =>
  Object.entries(list).flatMap(([step, { more = [], ...first }]) => {
    const bare = (['full', 'copy'] as const).flatMap((size): ListedFor[] => {
      const key = first[size];
      return key && !more.some((each) => each.key === key)
        ? [
            {
              step,
              key,
              size,
              ask: FIRST_KIND,
              on: [0, 0],
              look: { saw: 'apart' },
            },
          ]
        : [];
    });
    return [...more.map((answer) => ({ ...answer, step })), ...bare];
  });

/** The step whose picture an answer is part of: itself, or the one it was drawn for. */
const ownerOf = ({ step, by, for: other }: StepAnswer) => by ?? other ?? step;

type Steps = Pick<PhotoDocument, 'steps'>;

/** `answers` of steps that are there alone, drawn for ones that are. */
function ofSteps<T extends StepAnswer>(
  answers: readonly T[],
  { steps }: Steps,
) {
  const ids = new Set(steps.map(({ id }) => id));
  return answers.filter(
    (answer) => ids.has(answer.step) && ids.has(ownerOf(answer)),
  );
}

/** What a shape that a model finds is kept as (the first word of `ModelAnswer.ask`). */
const ASKED_AS: Partial<Record<AreaShape['kind'], readonly string[]>> = {
  subject: ['subject'],
  sky: ['sky'],
  depth: ['depth'],
  people: ['people'],
  // At a point or under a stroke, and in a box.
  object: ['thing', 'object'],
  // What the photo was seen to have, and each of them in its box.
  named: ['names', 'object'],
};
/** Of the things pressed and brushed over, this many are kept, the last ones; of each other kind, those of two pictures. */
const THINGS_KEPT = 8;
const PICTURES_KEPT = 2;
/** What strokes on an edge found (the engine's `edge-strokes.ts`): one for each edge painted on, so of as many. */
const STROKES = 'strokes';
/** The hair along an edge (the engine's `hair.ts`): of an edge's own, found again as strokes say where. */
const HAIR = 'hair';
const MANY: ReadonlySet<string> = new Set([
  ...(ASKED_AS.object ?? []),
  STROKES,
]);

/** Kinds of answers, and how many more of each than is usual are asked for. */
type Kinds = Map<string, number>;

/** The kinds of answers a selection is found by, or what is kept of it was. */
function askedIn(area: Area | null | undefined, kinds: Kinds) {
  const of = (shape: AreaShape): void => {
    switch (shape.kind) {
      case 'area':
      case 'moved':
        askedIn(shape.area, kinds);
        break;
      case 'calc':
        askedIn(shape.source, kinds);
        askedIn(shape.onto, kinds);
        break;
      case 'pixels':
        if (shape.found) of(shape.found);
        break;
      default:
        for (const kind of ASKED_AS[shape.kind] ?? []) {
          // Each of the things found by a name has one of its own.
          const more = shape.kind === 'named' ? shape.boxes.length : 0;
          kinds.set(kind, (kinds.get(kind) ?? 0) + more);
        }
    }
  };
  for (const { shape } of area?.parts ?? []) of(shape);
  for (const change of area?.modify ?? []) {
    if (
      change.kind === 'edge' &&
      change.strokes?.some(({ brush }) => brush === 'find')
    ) {
      kinds.set(STROKES, 0);
    }
    if (change.kind === 'hair') kinds.set(HAIR, kinds.get(HAIR) ?? 0);
  }
}

/** What was found for no layer that the photo's selections, and masks, are found by still. */
function askedStill(
  {
    steps,
    area,
    channels = [],
  }: Steps & Partial<Pick<PhotoDocument, 'area' | 'channels'>>,
  asked: PhotoAnswers['asked'] = [],
): ModelAnswer[] {
  if (!asked.length) return [];
  const kinds: Kinds = new Map();
  askedIn(area, kinds);
  for (const channel of channels) askedIn(channel.area, kinds);
  for (const { values } of steps) {
    if (values.mask === 'area') askedIn(values.maskSelection as Area, kinds);
    askedIn(values.keep as Area | null | undefined, kinds);
  }
  const left = new Map<string, number>();
  const last = [...asked].reverse().filter(({ ask }) => {
    const [kind] = ask.split(' ', 1);
    const usual = MANY.has(kind) ? THINGS_KEPT : PICTURES_KEPT;
    const count = left.get(kind) ?? usual + (kinds.get(kind) ?? 0);
    left.set(kind, count - 1);
    return kinds.has(kind) && count > 0;
  });
  return last.reverse();
}

/** The list with only what the photo still has: its steps, its snapshots and theirs. */
export function answersIn(
  photo: Steps &
    Partial<Pick<PhotoDocument, 'area' | 'channels'>> & {
      snapshots?: readonly Snapshot[];
    },
  answers: PhotoAnswers,
): PhotoAnswers {
  const left = (list: StepAnswers, of: Steps) =>
    listed(ofSteps(answersOn(list), of));
  // Snapshots not read yet are as they were kept.
  const { snapshots } = photo;
  const asked = askedStill(photo, answers.asked);
  return {
    ...(asked.length ? { asked } : {}),
    document: left(answers.document, photo),
    snapshots: snapshots
      ? Object.fromEntries(
          snapshots.flatMap(({ id }) => {
            const known = answers.snapshots[id];
            const layers = known && snapshotLayers(snapshots, id);
            const theirs = layers ? left(known, layers) : {};
            return Object.keys(theirs).length ? [[id, theirs]] : [];
          }),
        )
      : answers.snapshots,
  };
}

/** What a run drew so far of a document. */
export type Drew = {
  /** Every answer its steps are drawn with as they are now. */
  answers: readonly StepAnswer[];
  /** The steps whose full-size picture is there, with those on them that couldn't be drawn. */
  done: ReadonlyMap<string, readonly string[]>;
};

/**
 * A photo's answers once its document is drawn as far as `drew` says. What
 * is drawn whole (a step; a layer with all on it, by its last step) has
 * those it was drawn with now and no other. What isn't yet, is hidden, or
 * failed keeps those it had, but for one another takes the place of.
 */
export function answersAfter<T extends StepAnswer>(
  before: readonly T[],
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  { answers, done }: Drew,
): (T | StepAnswer)[] {
  if (!before.length) return [...answers];
  const keys = new Set(answers.map((each) => `${slotOf(each)} ${each.key}`));
  const slots = new Set(
    answers.filter(({ look }) => look.saw !== 'apart').map(slotOf),
  );
  const at = new Map(photo.steps.map(({ id }, index) => [id, index]));
  /** The last step of what is drawn as one with the step at `index`. */
  const lastWith = (index: number) => {
    const [board] = boardPath(photo, photo.steps[index]);
    let last = index;
    while (
      board &&
      photo.steps[last + 1] &&
      boardPath(photo, photo.steps[last + 1])[0] === board
    ) {
      last++;
    }
    return photo.steps[last].id;
  };
  const stays = (answer: T) => {
    const slot = slotOf(answer);
    if (slots.has(slot) || keys.has(`${slot} ${answer.key}`)) return false;
    const owner = ownerOf(answer);
    const index = at.get(owner);
    // Gone: left off what is kept, there for an undo.
    if (index === undefined) return true;
    const failed = done.get(lastWith(index));
    return (
      !failed || failed.includes(owner) || !isStepOn(photo, photo.steps[index])
    );
  };
  return [...before.filter(stays), ...answers];
}

/** Every answer on the list, once, by its key. */
export const answerKeys = ({
  document,
  snapshots,
  asked = [],
}: PhotoAnswers): string[] => [
  ...new Set(
    [
      ...[document, ...Object.values(snapshots)].flatMap(answersOn),
      ...asked,
    ].map(({ key }) => key),
  ),
];

/** The list with each answer as `change` has it. */
function eachAnswer(
  { document, snapshots, ...rest }: PhotoAnswers,
  change: (answer: ListedFor) => ListedFor,
): PhotoAnswers {
  const changed = (list: StepAnswers) => listed(answersOn(list).map(change));
  return {
    ...rest,
    document: changed(document),
    snapshots: Object.fromEntries(
      Object.entries(snapshots).map(([id, list]) => [id, changed(list)]),
    ),
  };
}

/** The list with every photo its answers saw under another id (a project's, opened). */
export const retargetAnswers = (
  answers: PhotoAnswers,
  to: Readonly<Record<string, string>>,
): PhotoAnswers =>
  eachAnswer(answers, (answer) =>
    answer.now
      ? {
          ...answer,
          now: Object.fromEntries(
            Object.entries(answer.now).map(([id, at]) => [to[id] ?? id, at]),
          ),
        }
      : answer,
  );

/** The list with none said to hold any more: each is known by its pixels alone. */
export const answersUnsaid = (answers: PhotoAnswers): PhotoAnswers =>
  eachAnswer(answers, ({ now: _, ...answer }) => answer);

/**
 * Tells the layers a list is kept with from others, as both are written: a
 * list found beside other layers than those (the app went between writing
 * the two; settings were matched into a work that was closed) says nothing
 * of what holds in them.
 */
export const layersDigest = ({
  steps,
  groups,
}: Pick<SavedDocument, 'steps' | 'groups'>): string =>
  hashString(stableStringify({ steps, groups }));

/* ---------- reading one kept ---------- */

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A key as the engine makes them: a file's name, and nothing that leads out of its folder. */
export const isAnswerKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w.-]{1,200}$/.test(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 1000;

const SAW = ['under', 'own', 'layer', 'photo', 'user', 'apart'] as const;

function readLook(raw: unknown): ModelAnswer['look'] | null {
  if (!isObject(raw)) return null;
  const saw = SAW.find((each) => each === raw.saw);
  if (!saw) return null;
  const also = Array.isArray(raw.with) ? raw.with.filter(isText) : [];
  return {
    saw,
    ...(isText(raw.of) ? { of: raw.of } : {}),
    ...(isText(raw.to) ? { to: raw.to } : {}),
    ...(raw.through === true ? { through: true } : {}),
    ...(also.length ? { with: also } : {}),
  };
}

function readAnswer(raw: unknown): ListedAnswer[] {
  if (!isObject(raw) || !isAnswerKey(raw.key) || !isText(raw.ask)) return [];
  const look = readLook(raw.look);
  const [width, height] = Array.isArray(raw.on) ? raw.on.map(Number) : [];
  if (!look || !(width > 0) || !(height > 0)) return [];
  if (raw.size !== 'full' && raw.size !== 'copy') return [];
  const now =
    isObject(raw.now) && Object.values(raw.now).every(Number.isFinite)
      ? (raw.now as Record<string, number>)
      : null;
  return [
    {
      key: raw.key,
      size: raw.size,
      ask: raw.ask,
      on: [width, height],
      look,
      ...(isText(raw.by) ? { by: raw.by } : {}),
      ...(isText(raw.for) ? { for: raw.for } : {}),
      ...(now ? { now } : {}),
    },
  ];
}

function readSteps(raw: unknown): StepAnswers {
  if (!isObject(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([id, step]) => {
      if (!isObject(step)) return [];
      const { full, copy } = step;
      const more = Array.isArray(step.more)
        ? step.more.flatMap(readAnswer)
        : [];
      const read: StepListed = {
        ...(isAnswerKey(full) ? { full } : {}),
        ...(isAnswerKey(copy) ? { copy } : {}),
        ...(more.length ? { more } : {}),
      };
      return Object.keys(read).length ? [[id, read]] : [];
    }),
  );
}

/** A list as it was kept; what of it doesn't read is left out. */
export function readAnswers(raw: unknown): PhotoAnswers {
  if (!isObject(raw)) return NO_ANSWERS;
  const asked = Array.isArray(raw.asked) ? raw.asked.flatMap(readAnswer) : [];
  return {
    ...(asked.length ? { asked } : {}),
    document: readSteps(raw.document),
    snapshots: isObject(raw.snapshots)
      ? Object.fromEntries(
          Object.entries(raw.snapshots)
            .map(([id, steps]) => [id, readSteps(steps)] as const)
            .filter(([, steps]) => Object.keys(steps).length),
        )
      : {},
  };
}
