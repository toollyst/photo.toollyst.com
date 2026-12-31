import {
  fillSteps,
  fillsAs,
  type PhotoDocument,
  saidHoles,
  toggleStep,
} from '@photo/doc';
import {
  historyOf,
  layerFrame,
  onStepsMade,
  type Photo,
  pictureAfter,
  stepIsOf,
  usePhotoStore,
} from '@photo/editor';

/*
 * What was erased in this window and isn't seen filled yet, hole by hole,
 * and which edit set each fill at work: so stopping takes back that edit,
 * or all that was never seen, and nothing that was erased before. Told from
 * the document, whichever way something was erased.
 */

type Doc = Pick<PhotoDocument, 'steps' | 'groups'>;
type Entry = ReturnType<typeof historyOf>['undo'][number];

/** An edit that erased, until all it had filled again is drawn at full size. */
type Going = { entry: Entry; fills: ReadonlySet<string> };

type Erasing = {
  /** What each hole not seen yet is, by its layer (`saidHoles`). */
  unseen: ReadonlyMap<string, ReadonlySet<string>>;
  /** The photo as those before them were last seen, and the edits since. */
  before: Doc | null;
  since: readonly Entry[];
  going: readonly Going[];
};

const NONE: Erasing = { unseen: new Map(), before: null, since: [], going: [] };

const all = new Map<string, Erasing>();
const erasingOf = (photoId: string) => all.get(photoId) ?? NONE;

/** The edits that erase: another of a fill's values is none. */
const ERASES: ReadonlySet<string> = new Set([
  'Erase',
  'Erase selection',
  'Fill selection',
  'Take back retouching',
]);

const listeners = new Set<(photoId: string) => void>();
/** Hears that holes were seen filled, or are gone. */
export function onErasingSeen(heard: (photoId: string) => void) {
  listeners.add(heard);
  return () => listeners.delete(heard);
}

const stopped = new Set<(photoId: string) => void>();
/** Hears that erasing was stopped: what waits for it goes too. */
export function onErasingStopped(heard: (photoId: string) => void) {
  stopped.add(heard);
  return () => stopped.delete(heard);
}

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Whether anything erased here wasn't seen filled yet. */
export const isErasing = (photoId: string): boolean =>
  erasingOf(photoId).unseen.size > 0;

/** The keys of the holes not seen filled yet, as the photo is now (`holeKey`). */
export function unseenHoles(photoId: string): ReadonlySet<string> {
  const photo = photoOf(photoId);
  const { unseen } = erasingOf(photoId);
  if (!photo || !unseen.size) return new Set();
  const frame = layerFrame(photo);
  return new Set(
    fillSteps(photo).flatMap((step) => {
      const whats = unseen.get(step.id);
      return whats
        ? saidHoles(step, frame)
            .filter(({ what }) => whats.has(what))
            .map(({ key }) => key)
        : [];
    }),
  );
}

function put(photoId: string, next: Erasing) {
  const had = erasingOf(photoId).unseen.size;
  if (!next.unseen.size && !next.going.length) all.delete(photoId);
  else {
    all.set(
      photoId,
      next.unseen.size ? next : { ...next, before: null, since: [] },
    );
  }
  if (next.unseen.size < had) for (const heard of listeners) heard(photoId);
}

/** The holes a photo has that `before` didn't, by their layer. */
function newHoles(before: Doc, after: Doc, frame: Photo['source'] | Size) {
  const had = new Set(
    fillSteps(before).flatMap((step) =>
      saidHoles(step, frame).map(({ what }) => what),
    ),
  );
  const made = new Map<string, Set<string>>();
  for (const step of fillSteps(after)) {
    for (const { what } of saidHoles(step, frame)) {
      if (had.has(what)) continue;
      made.set(step.id, (made.get(step.id) ?? new Set()).add(what));
    }
  }
  return made;
}

type Size = { width: number; height: number };

/** What the fills up to the last of `fills` are filled from, but the fills themselves. */
const under = ({ steps }: Doc, fills: ReadonlySet<string>) => {
  const last = steps.findLastIndex(({ id }) => fills.has(id));
  return steps
    .slice(0, last + 1)
    .filter(({ toolId }) => toolId !== 'layer:inpaint');
};

const sameSteps = (a: Doc['steps'], b: Doc['steps']) =>
  a.length === b.length && a.every((step, i) => step === b[i]);

/** An edit was made, or undone. */
function changed(photo: Photo, was: Photo, entry: Entry | null) {
  const now = erasingOf(photo.id);
  const frame = layerFrame(photo);
  const made =
    entry && ERASES.has(entry.label) ? newHoles(was, photo, frame) : null;
  if (now === NONE && !made?.size) return;
  // Those undone or taken out since are nothing to wait for.
  const there = new Map(
    fillSteps(photo).map((step) => [
      step.id,
      new Set(saidHoles(step, frame).map(({ what }) => what)),
    ]),
  );
  const unseen = new Map<string, ReadonlySet<string>>();
  for (const [id, whats] of now.unseen) {
    const left = [...whats].filter((what) => there.get(id)?.has(what));
    if (left.length) unseen.set(id, new Set(left));
  }
  let going = now.going.filter(({ fills }) =>
    sameSteps(under(photo, fills), under(was, fills)),
  );
  let before = now.before;
  let since = now.since;
  if (made?.size && entry) {
    if (!now.unseen.size) {
      before = was;
      since = [];
    }
    for (const [id, whats] of made) {
      unseen.set(id, new Set([...(unseen.get(id) ?? []), ...whats]));
    }
    // Those over the lowest hole read it, or may: they are filled again for it.
    const from = photo.steps.findIndex(({ id }) => made.has(id));
    const fills = new Set(
      fillSteps({ ...photo, steps: photo.steps.slice(from) }).map(
        ({ id }) => id,
      ),
    );
    going = [...going, { entry, fills }];
  }
  const { undo } = historyOf(usePhotoStore.getState(), photo.id);
  since = [
    ...since.filter((each) => undo.includes(each)),
    ...(entry ? [entry] : []),
  ];
  put(photo.id, { unseen, before, since, going });
}

usePhotoStore.subscribe((now, before) => {
  if (now.photos === before.photos) return;
  for (const [id, photo] of Object.entries(now.photos)) {
    const was = before.photos[id];
    if (photo === was) continue;
    if (!was) {
      all.delete(id);
      continue;
    }
    if (photo.steps === was.steps && photo.groups === was.groups) continue;
    const [a, b] = [historyOf(before, id).undo, historyOf(now, id).undo];
    const last = b.at(-1);
    const added = b.length > a.length || (last && last !== a.at(-1));
    const redone =
      historyOf(now, id).redo.length < historyOf(before, id).redo.length;
    changed(photo, was, added && !redone && last ? last : null);
  }
});

/** How far a fill is drawn as the photo is now: not yet, its first, smaller picture, or whole. */
export type Drawn = 'no' | 'first' | 'whole';

/** Notes what is drawn by now: a hole seen filled is no longer one that never was, and an edit all of whose fills are whole is done. */
export function noteFillsDrawn(
  photoId: string,
  drawn: (stepId: string) => Drawn,
) {
  const now = all.get(photoId);
  const photo = photoOf(photoId);
  if (!now || !photo) return;
  const unseen = new Map(now.unseen);
  for (const id of now.unseen.keys()) {
    if (drawn(id) !== 'no') unseen.delete(id);
  }
  const going = now.going.filter(({ fills }) =>
    [...fills].some(
      (id) =>
        photo.steps.some((step) => step.id === id) && drawn(id) !== 'whole',
    ),
  );
  if (unseen.size === now.unseen.size && going.length === now.going.length) {
    return;
  }
  put(photoId, { ...now, unseen, going });
}

onStepsMade(() => {
  for (const photoId of [...all.keys()]) {
    const photo = photoOf(photoId);
    if (!photo) {
      all.delete(photoId);
      continue;
    }
    noteFillsDrawn(photoId, (id) =>
      !stepIsOf(photoId, photo, id)
        ? 'no'
        : pictureAfter(photoId, id)?.preview === false
          ? 'whole'
          : 'first',
    );
  }
});

/** What was erased goes back to what it was in `then`: by undo while nothing else was done since, else by an edit of its own. */
function goBack(photoId: string, then: Doc, since: readonly Entry[]) {
  const store = usePhotoStore.getState();
  const { undo } = historyOf(store, photoId);
  const last = undo.slice(-since.length);
  if (since.length && since.every((entry, i) => entry === last[i])) {
    const ours = since.every(({ label }) => ERASES.has(label));
    if (ours) {
      for (let i = 0; i < since.length; i++) store.undo(photoId);
      return;
    }
  }
  store.edit(photoId, (now) => fillsAs(now, then));
}

/**
 * Stops the fill of a layer. What was asked for and never seen filled is as
 * if it never was; a fill seen, its full size on its way, takes back the
 * edit that set it at work. False when something else did: the layer is
 * another's to turn off, its holes kept.
 */
export function stopErasing(photoId: string, stepId: string): boolean {
  const { unseen, before, since, going } = erasingOf(photoId);
  const of = going.findLast(({ fills }) => fills.has(stepId));
  const own = unseen.has(stepId);
  if (!of && !own) return false;
  if (unseen.size && before) {
    const kept = before.steps.some(({ id }) => id === stepId);
    if (of || !kept) goBack(photoId, before, since);
    else {
      // New holes on a layer that is filled again for another reason: they
      // go, and it is turned off with those it had.
      usePhotoStore.getState().edit(photoId, (now) => {
        const back = fillsAs(now, before);
        const bare = back
          ? { ...now, steps: back.steps, groups: back.groups ?? now.groups }
          : now;
        const at = bare.steps.findIndex(({ id }) => id === stepId);
        const off = toggleStep(bare, at);
        return off && { ...off, groups: off.groups ?? bare.groups };
      });
    }
  } else if (of) {
    const { undo } = historyOf(usePhotoStore.getState(), photoId);
    goBack(photoId, of.entry.before, undo.slice(undo.indexOf(of.entry)));
  }
  for (const heard of stopped) heard(photoId);
  return true;
}
