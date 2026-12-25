import { type AreaChange, askNow, type PickMade, pickFlow } from '@photo/doc';
import {
  type Area,
  type AreaShape,
  renderEngine,
  sameData,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  areaBytes,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import {
  forgetFailedModels,
  getModels,
  modelsHere,
  useModelsHere,
} from '../../../shared/models';
import { heldTool, onEscape, SELECT, useTools } from '../../../shared/tools';
import { pickByHand } from './by-hand';
import { offerMask } from './masks';
import { itemsOf, THINGS, type Thing } from './things';

/*
 * One way to what a hand has found in the photo, whichever button, tool or
 * list asks for it: its models on this device first (asked for by the
 * person, never by this), then the photo at rest, then found, then one
 * edit. Until it is found nothing of the document changes, and it is
 * dropped by Stop, by Escape, by asking for something else, by going on to
 * something else: what a model still works out of it changes nothing, and
 * is there when it is asked for again.
 */

export type Finding = {
  photoId: string;
  thing: Thing;
  stage: /** Its models are not on this device: missing, on their way, or failed (`useModelsNeed`). */
    | 'models'
    /** What was asked for before still runs: a model can't be stopped. */
    | 'waiting'
    | 'finding'
    /** A model could not do it here. */
    | 'failed';
};

export const useFinding = create<{ now: Finding | null }>(() => ({
  now: null,
}));

type Job = {
  photoId: string;
  thing: Thing;
  live: boolean;
  /** Does it all again: Try again. */
  again: () => void;
  drop: () => void;
};

let job: Job | null = null;
/** The thing whose models something waited for, and went on with. */
let tookUp: Thing | null = null;

/** What was asked of the photos and hasn't answered yet, by what it runs. */
const running = new Map<Promise<unknown>, string>();

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const say = (now: Job, stage: Finding['stage']) => {
  if (!now.live) return;
  const { photoId, thing } = now;
  const before = useFinding.getState().now;
  if (
    before?.photoId === photoId &&
    before.thing === thing &&
    before.stage === stage
  ) {
    return;
  }
  useFinding.setState({ now: { photoId, thing, stage } });
};

type Stacks = Pick<
  ReturnType<typeof usePhotoStore.getState>,
  'undoStack' | 'redoStack'
>;

/** Whether Undo or Redo came between two states of a photo's history. */
export function traveled(photoId: string, before: Stacks, now: Stacks) {
  const last = (stacks: Stacks, of: keyof Stacks) =>
    stacks[of][photoId]?.at(-1);
  const undone = last(before, 'undoStack');
  const redone = last(before, 'redoStack');
  return (
    (!!undone && last(now, 'redoStack') === undone) ||
    (!!redone && last(now, 'undoStack') === redone)
  );
}

/** Begins a job, in place of the one before; it is dropped as soon as the person goes on to something else. */
function begin(photoId: string, thing: Thing, again: () => void): Job {
  job?.drop();
  const selected = photoOf(photoId)?.area ?? null;
  const tool = heldTool(photoId);
  const now: Job = {
    photoId,
    thing,
    live: true,
    again,
    drop: () => {
      if (!now.live) return;
      now.live = false;
      for (const each of stop) each();
      if (job !== now) return;
      job = null;
      useFinding.setState({ now: null });
    },
  };
  const stop = [
    usePhotoStore.subscribe((state, before) => {
      if (
        state.activeId !== photoId ||
        (state.photos[photoId]?.area ?? null) !== selected ||
        !state.photos[photoId] ||
        traveled(photoId, before, state)
      ) {
        now.drop();
      }
    }),
    useTools.subscribe(() => {
      // From nothing in hand, taking a tool puts nothing down.
      if (tool !== SELECT && heldTool(photoId) !== tool) now.drop();
    }),
    onEscape('work', () => {
      now.drop();
      return true;
    }),
  ];
  job = now;
  return now;
}

/** Runs `use` until a store says what is waited for, or the job is dropped; false when it was. */
function until(
  now: Job,
  is: () => boolean,
  ...stores: {
    subscribe: (listener: () => void) => () => void;
  }[]
): Promise<boolean> {
  return new Promise((resolve) => {
    const look = () => {
      const done = !now.live || is();
      if (!done) return false;
      resolve(now.live);
      return true;
    };
    if (look()) return;
    const stops = [...stores, useFinding].map((store) =>
      store.subscribe(() => {
        if (look()) for (const each of stops) each();
      }),
    );
  });
}

/** Its models on this device: at once, or once the person has them downloaded; false when it was dropped meanwhile. */
async function withModels(now: Job): Promise<boolean> {
  const items = itemsOf(now.thing);
  if (await modelsHere(items)) return now.live;
  if (!now.live) return false;
  // What failed before is asked for anew.
  forgetFailedModels(items);
  say(now, 'models');
  const came = await until(
    now,
    () => items.every((item) => useModelsHere.getState()[item]?.here),
    useModelsHere,
  );
  if (came) tookUp = now.thing;
  return came;
}

/** The photo's picture is there as it is now, and no hand is changing it. */
const atRest = (now: Job) =>
  until(
    now,
    () =>
      !usePhotoStore.getState().computing[now.photoId] &&
      !useTools.getState().following,
    usePhotoStore,
    useTools,
  );

/** Waits for what was asked for before and still runs: one thing is looked for at a time. */
async function turn(now: Job, of: string): Promise<boolean> {
  for (;;) {
    const before = [...running].flatMap(([asked, by]) =>
      by === of ? [] : [asked],
    );
    if (!before.length) return now.live;
    say(now, 'waiting');
    await Promise.race([Promise.allSettled(before), until(now, () => false)]);
    if (!now.live) return false;
  }
}

/** Runs what a model does, known to those that come after it until it is over; `of`: the photo, and the models' items. */
export function runs<T>(work: Promise<T>, of: string): Promise<T> {
  running.set(work, of);
  const over = () => running.delete(work);
  work.then(over, over);
  return work;
}

const alone = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** The shape a model finds, to see whether anything of it is there: what all but it is of, for the background. */
const foundIn = (shape: AreaShape): AreaShape =>
  shape.kind === 'area' && shape.area.invert && shape.area.parts.length === 1
    ? shape.area.parts[0].shape
    : shape;

/** Whether two states of a photo show the same picture: what was found in one is there in the other. */
const isSamePicture = (then: Photo, now: Photo) =>
  sameData(askNow(then, { kind: 'things' }), askNow(now, { kind: 'things' }));

/** Says nothing of it is there; the selection is as it was. */
function sayNone(thing: Thing) {
  const { none, instead } = THINGS[thing];
  toast.add({
    type: 'info',
    title: translate(none),
    description: instead && translate(instead),
  });
}

/** What is looked for: a shape, or what makes one of what the photo says by then; null when nothing is there. */
type Wanted = AreaShape | (() => Promise<AreaShape | null>);

/** One look at the photo as it is: what it made, `again` when the photo changed meanwhile, null for nothing. */
async function look(
  now: Job,
  wanted: Wanted,
  change: AreaChange,
): Promise<PickMade | 'again' | null> {
  const { photoId, thing } = now;
  const photo = photoOf(photoId);
  if (!photo) return null;
  const { selections } = renderEngine;
  const shape = typeof wanted === 'function' ? await wanted() : wanted;
  if (!now.live) return null;
  if (!shape) {
    now.drop();
    sayNone(thing);
    return null;
  }
  const made = await pickFlow(photo, shape, change, photoPorts(photoId));
  if (!now.live) return null;
  if ('problem' in made) {
    now.drop();
    if (made.problem === 'empty') sayNone(thing);
    return null;
  }
  // A color has the pixel it was picked at: only what a model finds may be nowhere.
  const found = alone(foundIn(made.shape));
  const mask =
    made.shape.kind === 'color'
      ? null
      : await selections.mask(
          await areaBytes(photoId, { ...photo, area: found }),
        );
  const latest = photoOf(photoId);
  if (!now.live || !latest || !isSamePicture(photo, latest)) {
    if (mask) selections.letGo(mask);
    return now.live ? 'again' : null;
  }
  // Its own edit is no reason to drop it.
  now.drop();
  if (mask && !mask.bounds) {
    selections.letGo(mask);
    sayNone(thing);
    return null;
  }
  const key = pickByHand(photoId, made.make);
  const area = photoOf(photoId)?.area;
  if (mask) {
    if (key && area && sameData(area, found)) offerMask(photoId, area, mask);
    else selections.letGo(mask);
  }
  return key ? made : null;
}

/**
 * Finds a thing in the photo and selects it, in place of the selection or
 * combined with it: one edit, once it is found. What it made (the shape
 * with what it keeps); null when nothing was, which is said.
 */
export async function findArea(
  photoId: string,
  thing: Thing,
  shape: Wanted,
  change: AreaChange = 'replace',
): Promise<PickMade | null> {
  const now = begin(photoId, thing, () => {
    void findArea(photoId, thing, shape, change);
  });
  const of = `${photoId} ${itemsOf(thing)}`;
  if (!(await withModels(now))) return null;
  try {
    for (;;) {
      if (!(await atRest(now)) || !(await turn(now, of))) return null;
      say(now, 'finding');
      const made = await runs(look(now, shape, change), of);
      if (made !== 'again') return made;
    }
  } catch (error) {
    console.warn(error);
    say(now, 'failed');
    return null;
  }
}

/** Does something of the photo's own that takes a thing's models (its cut-out): once they are on this device, in one way with the rest. */
export async function withThing(
  photoId: string,
  thing: Thing,
  make: () => void,
) {
  const now = begin(photoId, thing, () => {
    void withThing(photoId, thing, make);
  });
  const here = await withModels(now);
  now.drop();
  if (here) make();
}

/** Drops what is being looked for; everything is as it was. */
export const stopFinding = () => job?.drop();

/** Looks for it again after it failed. */
export const findAgain = () => job?.again();

/**
 * Downloads a thing's models, asked by the person: what waits for them
 * goes on by itself. When nothing does any more (`wanted`: a tool in hand
 * that uses them), that they are there is said once.
 */
export async function getThing(thing: Thing, wanted?: () => boolean) {
  tookUp = null;
  if ((await getModels(itemsOf(thing))) !== 'here') return;
  if (tookUp === thing || wanted?.()) return;
  toast.add({ type: 'success', title: translate(THINGS[thing].ready) });
}
