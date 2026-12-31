import {
  BODY_DEFAULTS,
  BODY_SETTINGS,
  type BodySettings,
  bodySettingsAfter,
  bodyShapeOf,
  bodyStepFor,
  type Edit,
  FACE_DEFAULTS,
  FACE_SETTINGS,
  type FaceSettings,
  type FoundBody,
  type FoundFace,
  faceSettingsAfter,
  faceSettingsOf,
  faceStepFor,
  headOf,
  keptPerson,
  orderBodies,
  orderFaces,
  type PersonKept,
  type PhotoDocument,
  personOf,
  reshapeBody,
  reshapeFace,
  type Step,
  stepZone,
} from '@photo/doc';
import {
  findSeen,
  forgetAssets,
  layerFrame,
  msg,
  type Photo,
  photoPorts,
  type Thing,
  usePhotoStore,
} from '@photo/editor';
import type { Area, FormValues, Person, Rect } from '@photo/engine';
import { eyesShut } from '@photo/engine';
import { create } from 'zustand';

import { photoKey } from '../../../shared/lib/photo-key';
import { say } from '../../../shared/lib/say';
import {
  byHand,
  layBend,
  liftStrokes,
} from '../../../shared/model/tools/strokes';
import { usePart } from './people-parts';

/*
 * The faces and the bodies found on a photo, whom a hand reshapes, and what
 * it does to them: found once for the picture its layers draw on, picked by
 * a press, moved while the hand is on them (`useMoving`) and put on the
 * photo once it lets go, each in a layer of their own.
 */

export type PeopleKind = 'face' | 'body';
export type PeopleSettings = Partial<FaceSettings & BodySettings>;

/** One found: their points and where they are (0–1), and where their head is. */
export type Someone = (FoundFace | FoundBody) & { head: Rect };

type Seen = {
  /** The picture they were found on. */
  key: string;
  found: readonly Someone[];
  /** Who they may be of. */
  people: readonly Person[];
  /** Who each is of, as far as it was asked: null, no one could be told apart. */
  kept: Readonly<Record<number, PersonKept | null | undefined>>;
};

type OfKind<T> = Readonly<Partial<Record<PeopleKind, T>>>;

export const useSeen = create<
  Readonly<Record<string, OfKind<Seen> | undefined>>
>(() => ({}));
const usePicked = create<Readonly<Record<string, OfKind<number> | undefined>>>(
  () => ({}),
);
/** What a hand has them at now, and not on the photo yet. */
export const useMoving = create<{
  now: { photoId: string; kind: PeopleKind; set: PeopleSettings } | null;
}>(() => ({ now: null }));

export const THING: Readonly<Record<PeopleKind, Thing>> = {
  face: 'faces',
  body: 'bodies',
};

/** What is told by the picture the layers draw on: a crop makes another. */
const groundKey = (photo: Photo) => {
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  return photoKey(photo, {
    steps: first < 0 ? photo.steps : photo.steps.slice(0, first),
    groups: {},
  });
};

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

export const stepOf = (
  photo: PhotoDocument,
  kind: PeopleKind,
  someone: Someone,
): Step | undefined =>
  kind === 'face' ? faceStepFor(photo, someone) : bodyStepFor(photo, someone);

/** The settings they have on the photo. */
export function settingsOf(
  photo: PhotoDocument,
  kind: PeopleKind,
  someone: Someone,
): PeopleSettings {
  if (kind === 'face') return faceSettingsOf(photo, someone);
  const step = bodyStepFor(photo, someone);
  return step ? bodyShapeOf(step) : BODY_DEFAULTS;
}

/** Those with some of them changed. */
export const settingsWith = (
  kind: PeopleKind,
  now: PeopleSettings,
  set: PeopleSettings,
): PeopleSettings =>
  kind === 'face'
    ? faceSettingsAfter(now as FaceSettings, set)
    : bodySettingsAfter(now as BodySettings, set);

/** What a layer of theirs has when no one is moved by it: the skin stays. */
export const plainOf = (kind: PeopleKind): FormValues => {
  const [keys, start] =
    kind === 'face'
      ? [[...FACE_SETTINGS, 'eyesApart'], FACE_DEFAULTS]
      : [BODY_SETTINGS, BODY_DEFAULTS];
  return Object.fromEntries(
    keys.map((key) => [key, (start as FormValues)[key]]),
  );
};
export const PLAIN: Readonly<Record<PeopleKind, FormValues>> = {
  face: plainOf('face'),
  body: plainOf('body'),
};

const setSeen = (photoId: string, kind: PeopleKind, seen: Seen) =>
  useSeen.setState((all) => ({ [photoId]: { ...all[photoId], [kind]: seen } }));

/** Finds them on the photo, once its models are here, and who is picked told apart. */
export function lookFor(photoId: string, kind: PeopleKind) {
  void findSeen(
    photoId,
    THING[kind],
    async (photo): Promise<Seen> => {
      const ports = photoPorts(photoId);
      const found: Someone[] =
        kind === 'face'
          ? orderFaces(await ports.faces()).map((each) => ({
              ...each,
              head: each.box,
            }))
          : orderBodies(await ports.bodies()).map((each) => ({
              ...each,
              head: headOf(each),
            }));
      const seen: Seen = {
        key: groundKey(photo),
        found,
        people: found.length ? await ports.people() : [],
        kept: {},
      };
      const index = firstOf(photo, kind, seen);
      if (index === null || !lacksPerson(photo, kind, seen, index)) return seen;
      return { ...seen, kept: { [index]: await whoOf(photo, seen, index) } };
    },
    (seen) => {
      setSeen(photoId, kind, seen);
      const photo = photoOf(photoId);
      if (!photo) return;
      if (!seen.found.length) sayNone(kind);
      pick(photoId, kind, firstOf(photo, kind, seen));
    },
  );
}

const sayNone = (kind: PeopleKind) =>
  kind === 'face'
    ? say(
        msg('No face was found'),
        msg(
          'One turned far away, covered or very small isn’t seen. Liquify moves anything by hand.',
        ),
      )
    : say(msg('No body was found'), msg('Liquify moves anything by hand.'));

/** Whose layer is selected, or the only one there: whom a tool begins with. */
function firstOf(photo: Photo, kind: PeopleKind, { found }: Seen) {
  const { selection } = photo;
  const at =
    selection.kind === 'step'
      ? found.findIndex(
          (each) => stepOf(photo, kind, each)?.id === selection.stepId,
        )
      : -1;
  return at >= 0 ? at : found.length === 1 ? 0 : null;
}

/** Whether it isn't known yet who one is of, and what is behind them is to stay. */
function lacksPerson(
  photo: Photo,
  kind: PeopleKind,
  { found, kept }: Seen,
  index: number,
) {
  const someone = found[index];
  if (!someone || kept[index] !== undefined) return false;
  return (
    settingsOf(photo, kind, someone).background !== false &&
    !stepOf(photo, kind, someone)?.values.person
  );
}

/** Who one is of, told apart; null when no one can be. */
async function whoOf(
  photo: Photo,
  { found, people }: Seen,
  index: number,
): Promise<PersonKept | null> {
  const person = personOf(people, found[index]);
  if (person === null) return null;
  return keptPerson(photo, { people, person }, photoPorts(photo.id));
}

/** Picks one of those found: they are told apart first, when that isn't known. */
export function pick(photoId: string, kind: PeopleKind, index: number | null) {
  usePicked.setState((all) => ({
    [photoId]: { ...all[photoId], [kind]: index ?? undefined },
  }));
  tellApart(photoId, kind);
  // Of a face that blinked, what is wrong with it first.
  const photo = photoOf(photoId);
  const someone =
    kind === 'face' && index !== null
      ? useSeen.getState()[photoId]?.face?.found[index]
      : null;
  if (photo && someone && eyesShut(someone.points, layerFrame(photo)).length) {
    usePart.setState({ part: 'eyes' });
  }
}

export function tellApart(photoId: string, kind: PeopleKind) {
  const photo = photoOf(photoId);
  const seen = useSeen.getState()[photoId]?.[kind];
  const index = usePicked.getState()[photoId]?.[kind];
  if (!photo || !seen || index === undefined) return;
  if (!lacksPerson(photo, kind, seen, index)) return;
  void findSeen(
    photoId,
    THING[kind],
    (now) => whoOf(now, seen, index),
    (who) => {
      const latest = useSeen.getState()[photoId]?.[kind];
      if (latest?.key !== seen.key) return;
      const kept = { ...latest.kept, [index]: who };
      setSeen(photoId, kind, { ...latest, kept });
    },
  );
}

export type Picked = {
  index: number;
  someone: Someone;
  step: Step | undefined;
  /** What they have on the photo, and what the hand has them at. */
  own: PeopleSettings;
  settings: PeopleSettings;
  /** Who they are of; null: all of the picture moves with them. */
  person: Area | null;
  /** That is known, or needn't be. */
  ready: boolean;
};

function pickedIn(
  photo: Photo,
  kind: PeopleKind,
  seen: Seen | undefined,
  index: number | undefined,
  set: PeopleSettings | null,
): Picked | null {
  const someone = index === undefined ? undefined : seen?.found[index];
  if (!seen || !someone || index === undefined) return null;
  const step = stepOf(photo, kind, someone);
  const own = settingsOf(photo, kind, someone);
  const settings = set ? settingsWith(kind, own, set) : own;
  const kept = seen.kept[index];
  const known = (step?.values.person ?? kept?.area ?? null) as Area | null;
  return {
    index,
    someone,
    step,
    own,
    settings,
    person: settings.background === false ? null : known,
    ready: !lacksPerson(photo, kind, seen, index),
  };
}

/** Those found on the photo as it is, and the one picked. */
export function usePeople(photo: Photo, kind: PeopleKind) {
  const all = useSeen((s) => s[photo.id]?.[kind]);
  const index = usePicked((s) => s[photo.id]?.[kind]);
  const set = useMoving(({ now }) =>
    now?.photoId === photo.id && now.kind === kind ? now.set : null,
  );
  const seen = all?.key === groundKey(photo) ? all : undefined;
  return {
    /** None yet: they are to be looked for. */
    seen: !!seen,
    found: seen?.found ?? [],
    moving: !!set,
    picked: pickedIn(photo, kind, seen, index, set),
  };
}

const pickedNow = (photo: Photo, kind: PeopleKind) =>
  pickedIn(
    photo,
    kind,
    useSeen.getState()[photo.id]?.[kind],
    usePicked.getState()[photo.id]?.[kind],
    null,
  );

/** The hand has the one picked so now: the stage shows it, the photo is as it was. */
export const moveTo = (
  photoId: string,
  kind: PeopleKind,
  set: PeopleSettings,
) =>
  useMoving.setState(({ now }) => ({
    now: {
      photoId,
      kind,
      set: {
        ...(now?.photoId === photoId && now.kind === kind ? now.set : {}),
        ...set,
      },
    },
  }));

/** The hand let go: what it has goes on the photo, one undo; `done` false, it is dropped. */
export function letGo(done = true) {
  const { now } = useMoving.getState();
  if (!now) return;
  if (done) put(now.photoId, now.kind, now.set);
  useMoving.setState({ now: null });
}

/** The assets of those told apart that a layer took: they are its own from then on. */
const taken = new Set<string>();

/** Puts settings of the one picked on the photo: one undo, or one for all of `key`. */
export function put(
  photoId: string,
  kind: PeopleKind,
  set: PeopleSettings,
  { key, live }: { key?: string; live?: boolean } = {},
) {
  const photo = photoOf(photoId);
  const picked = photo && pickedNow(photo, kind);
  if (!picked) return;
  const { someone, step } = picked;
  const kept = step?.values.person
    ? null
    : useSeen.getState()[photoId]?.[kind]?.kept[picked.index];
  const bends = Object.keys(set).some((each) => each in PLAIN[kind]);
  if (bends) layBend(photoId);
  const made = byHand(photoId, () =>
    usePhotoStore.getState().edit(photoId, (now, others) => {
      const person = kept?.area;
      const edit: Edit<string> | null =
        kind === 'face'
          ? reshapeFace(now, { face: someone, person, set }, others)
          : reshapeBody(now, { body: someone, person, set }, others);
      return edit && { ...edit, ...(key ? { key } : {}), live };
    }),
  );
  if (made === undefined) {
    if (bends) liftStrokes(photoId);
    return;
  }
  if (kept) taken.add(kept.asset);
}

/** The tool is put down: who no layer took is let go of. */
export function putAway(photoId: string, kind: PeopleKind) {
  letGo(false);
  const seen = useSeen.getState()[photoId]?.[kind];
  if (!seen) return;
  const free = Object.entries(seen.kept).filter(
    ([, who]) => who && !taken.has(who.asset),
  );
  if (!free.length) return;
  const kept = { ...seen.kept };
  for (const [index] of free) delete kept[Number(index)];
  setSeen(photoId, kind, { ...seen, kept });
  forgetAssets(free.flatMap(([, who]) => (who ? [who.asset] : [])));
}
