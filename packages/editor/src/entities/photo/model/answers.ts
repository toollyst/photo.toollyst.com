import {
  answersAfter,
  answersIn,
  answersOn,
  type Drew,
  type ListedFor,
  listed,
  NO_ANSWERS,
  type PhotoAnswers,
  type PhotoDocument,
  photosSeen,
  type Snapshot,
  sawTheSame,
  showTheSame,
  snapshotLayers,
  stepRefs,
} from '@photo/doc';
import {
  type KnownAnswers,
  renderEngine,
  type StepAnswer,
  slotOf,
} from '@photo/engine';

import { usePhotoStore } from './store';

/*
 * What models answered for each open photo's steps (`doc`'s `answers.ts`):
 * told by the engine as steps are drawn, given back to it when a work or a
 * project opens. The answers themselves are the engine's; here is which of
 * them the photo still uses, for whoever keeps the photo, and which of
 * those it had before still hold as it is now, whatever its pixels are
 * here (another device reads a photo a hair differently; the app was
 * updated): the document around each step, and the photos it reads, are as
 * they were when the model looked (`answer-seen.ts`).
 */

type Document = Pick<PhotoDocument, 'steps' | 'groups'>;
type Photos = Readonly<
  Record<string, (Document & { updatedAt: number }) | undefined>
>;

/** What an answer was given for. */
type From = {
  of: Document;
  /**
   * The photos it saw, as they were then; for one of an opened list only
   * when that was (`updatedAt`), until the photo is seen to be as it was.
   */
  photos: Map<string, Document | number>;
};

/** By answer; none for one known by its pixels alone. */
const givenFor = new WeakMap<object, From>();

type Held = {
  /** The document's as it is now. */
  list: StepAnswer[];
  snapshots: PhotoAnswers['snapshots'];
  /** Those it opened with: an undo back to there finds them again. */
  opened: readonly StepAnswer[];
  /** Its snapshots', by the snapshot's id, once looked for. */
  taken: Map<string, readonly StepAnswer[]>;
  /** Every one its steps had, by step. */
  keys: Map<string, Set<string>>;
  /** What whoever keeps the photo was last told, to tell it once. */
  said: string;
};

const photosHeld = new Map<string, Held>();
/** Photos on a file that isn't the one their settings were made on. */
const others = new Set<string>();
const listeners = new Set<(photoId: string) => void>();

const openPhotos = (): Photos => usePhotoStore.getState().photos;

function heldOf(photoId: string): Held {
  let held = photosHeld.get(photoId);
  if (!held) {
    held = {
      list: [],
      snapshots: {},
      opened: [],
      taken: new Map(),
      keys: new Map(),
      said: '',
    };
    photosHeld.set(photoId, held);
  }
  return held;
}

function remember({ keys }: Held, answers: readonly StepAnswer[]) {
  for (const { step, key } of answers) {
    const had = keys.get(step) ?? new Set();
    keys.set(step, had.add(key));
  }
}

/** Whether what `answer` was given for is there as it was, in `document`. */
function holds(
  answer: StepAnswer,
  document: Document,
  photos: Photos,
): boolean {
  const from = givenFor.get(answer);
  if (!from) return false;
  for (const [id, was] of from.photos) {
    const photo = photos[id];
    if (!photo || others.has(id)) return false;
    if (typeof was !== 'number') {
      if (!showTheSame(was, photo)) return false;
    } else if (photo.updatedAt === was) {
      // It is as it was: from now on known by what it is, not when.
      from.photos.set(id, { steps: photo.steps, groups: photo.groups });
    } else return false;
  }
  return sawTheSame(from.of, document, answer);
}

/** Every photo an answer saw, those they read too. */
function photosBehind(answer: StepAnswer, document: Document, photos: Photos) {
  const all = new Set<string>();
  const left = photosSeen(document, answer);
  while (left.length) {
    const id = left.pop() as string;
    if (all.has(id)) continue;
    all.add(id);
    left.push(...stepRefs(photos[id]?.steps ?? []));
  }
  return all;
}

/** The answers as kept with `document`: those that hold in it say so. */
const marked = (
  answers: readonly StepAnswer[],
  document: Document,
  photos: Photos,
): ListedFor[] =>
  answers.map((answer) => {
    if (!holds(answer, document, photos)) return answer;
    const seen = [...(givenFor.get(answer)?.photos.keys() ?? [])];
    const now = Object.fromEntries(
      seen.map((id) => [id, photos[id]?.updatedAt ?? 0]),
    );
    return { ...answer, now };
  });

/**
 * A run drew `document` as far as `drew` says, reading `settled` of the
 * other photos: those whose own picture was theirs as it is then.
 */
export function noteAnswers(
  photoId: string,
  document: Document,
  drew: Drew,
  settled: ReadonlyMap<string, Document>,
) {
  if (!drew.answers.length && !photosHeld.get(photoId)?.list.length) return;
  const held = heldOf(photoId);
  const photos = openPhotos();
  const placeOf = (answer: StepAnswer) => `${slotOf(answer)} ${answer.key}`;
  const before = new Map(held.list.map((each) => [placeOf(each), each]));
  const answers = drew.answers.map((answer) => {
    const last = before.get(placeOf(answer));
    if (last && holds(last, document, photos)) return last;
    const behind = [...photosBehind(answer, document, photos)];
    const read = behind.map((id) => [id, settled.get(id)] as const);
    if (read.every((each): each is [string, Document] => !!each[1])) {
      const { steps, groups } = document;
      givenFor.set(answer, { of: { steps, groups }, photos: new Map(read) });
    }
    return answer;
  });
  held.list = answersAfter(held.list, document, { ...drew, answers });
  remember(held, answers);
  const photo = usePhotoStore.getState().photos[photoId];
  const said = photo ? JSON.stringify(answersOf(photo)) : held.said;
  if (said === held.said) return;
  held.said = said;
  for (const told of listeners) told(photoId);
}

/**
 * What models answered that the photo still uses, its snapshots too; what
 * is of no step of its left out. `photos`: the open ones, when some are
 * just closing.
 */
export function answersOf(
  photo: Document & { id: string; snapshots?: readonly Snapshot[] },
  photos = openPhotos(),
): PhotoAnswers {
  const held = photosHeld.get(photo.id);
  if (!held) return NO_ANSWERS;
  const document = listed(marked(held.list, photo, photos));
  return answersIn(photo, { document, snapshots: held.snapshots });
}

/**
 * A photo opens with what was answered for it before: `files` by key, those
 * that are there, and the `document` they were kept with. `same`: on the
 * very file it was on; else they are known by their pixels alone.
 */
export function openWithAnswers(
  photoId: string,
  known: PhotoAnswers,
  files: Record<string, Blob>,
  document: Document,
  same = true,
) {
  photosHeld.delete(photoId);
  const held = heldOf(photoId);
  if (!same) others.add(photoId);
  held.snapshots = known.snapshots;
  held.opened = answersOn(known.document).map(({ now, ...answer }) => {
    if (now) {
      const photos = new Map(Object.entries(now));
      givenFor.set(answer, { of: document, photos });
    }
    return answer;
  });
  held.list = [...held.opened];
  remember(held, held.opened);
  for (const list of Object.values(known.snapshots)) {
    remember(held, answersOn(list));
  }
  if (Object.keys(files).length) renderEngine.givePictures(photoId, files);
}

/** A snapshot's answers, as the layers it has were when it was taken. */
function takenWith(
  held: Held,
  snapshots: readonly Snapshot[],
  id: string,
): readonly StepAnswer[] {
  const known = held.taken.get(id);
  if (known) return known;
  const list = held.snapshots[id];
  const of = list && snapshotLayers(snapshots, id);
  if (!of) return [];
  const answers = answersOn(list).map(({ now, ...answer }) => {
    if (now) {
      givenFor.set(answer, { of, photos: new Map(Object.entries(now)) });
    }
    return answer;
  });
  held.taken.set(id, answers);
  return answers;
}

/**
 * What the engine may go by to draw `document` for the photo: its own, or
 * one drawn apart from it (a proposal looked at).
 */
export function answersKnown(
  photoId: string,
  document: Document,
): KnownAnswers | undefined {
  const held = photosHeld.get(photoId);
  if (!held?.keys.size) return undefined;
  const photos = openPhotos();
  const { snapshots = [] } = usePhotoStore.getState().photos[photoId] ?? {};
  const before = [
    ...snapshots.flatMap(({ id }) => takenWith(held, snapshots, id)),
    // The document's own over a snapshot's of the same.
    ...held.opened,
  ];
  return {
    bound: others.has(photoId)
      ? {}
      : Object.fromEntries(
          before
            .filter((answer) => holds(answer, document, photos))
            .map((answer) => [
              slotOf(answer),
              { key: answer.key, on: answer.on },
            ]),
        ),
    keys: Object.fromEntries(
      [...held.keys].map(([step, keys]) => [step, [...keys]]),
    ),
  };
}

/** A snapshot just taken keeps those its layers were all drawn with then. */
export function answersForSnapshot(photoId: string, snapshotId: string) {
  const held = photosHeld.get(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!held || !photo) return;
  const now = marked(held.list, photo, openPhotos()).filter((each) => each.now);
  const { document } = answersIn(photo, {
    document: listed(now),
    snapshots: {},
  });
  if (!Object.keys(document).length) return;
  held.snapshots = { ...held.snapshots, [snapshotId]: document };
  for (const told of listeners) told(photoId);
}

/** The photo closed, and what was to be kept of it is. */
export function forgetAnswers(photoId: string) {
  photosHeld.delete(photoId);
  others.delete(photoId);
}

/** Calls `told` as a photo's answers change, until what it returns is called. */
export function onAnswers(told: (photoId: string) => void): () => void {
  listeners.add(told);
  return () => {
    listeners.delete(told);
  };
}
