import {
  brushMargin,
  type EraseBy,
  fillSteps,
  holeKey,
  holesOf,
  type PhotoDocument,
  piecesTouch,
  retouchOn,
  saidHoles,
  strokePiece,
  withStrokeMargin,
} from '@photo/doc';
import {
  addPiece,
  changePieces,
  dropPieces,
  eraseUnder,
  heldTool,
  holdingLeave,
  insideOf,
  itemsOf,
  layerFrame,
  modelsHere,
  onSettle,
  type Photo,
  type RetouchAt,
  strokesInside,
  takeBackUnder,
  toldChanged,
  usePhotoStore,
  useTools,
  withThing,
} from '@photo/editor';
import type { Area, PixelBox, Stroke, StrokeOnScreen } from '@photo/engine';
import { say } from '../../../shared/lib/say';
import { atNow } from '../../../shared/model/stage/aim';
import { OUTSIDE } from '../../../shared/model/stage/aim-words';
import { fillByNow } from '../../../shared/model/tools/area-work';
import {
  isErasing,
  onErasingSeen,
  onErasingStopped,
  unseenHoles,
} from '../../../shared/model/tools/erasing';
import { insideNow } from '../../../shared/model/tools/inside';
import {
  byHand,
  cameStrokes,
  comeStrokes,
  layStrokes,
} from '../../../shared/model/tools/strokes';
import { sayNothingThere } from './paint';
import { ERASE, gathers, useRetouch } from './settings';
import { showFirst } from './show';
import { NO_MODEL, TOO_WIDE } from './words';

/*
 * Erasing with a brush. Strokes one after another are one thing to erase:
 * once the hand rests they are filled together, one undo. One painted on a
 * hole that is being filled goes in at once, so that one is filled as one;
 * one apart from it waits until something of that fill is seen. All the
 * while they are the hand's: Undo takes back the last.
 */

/** The hand rests once it did nothing for so long (ms): longer than between the strokes of one thing, shorter than a wait is felt. */
const REST = 500;

/** A stroke that waits. */
type Waiting = {
  shown: StrokeOnScreen;
  erases: true;
  back: boolean;
  at: RetouchAt;
  within: Area | null;
};

const isWaiting = (piece: unknown): piece is Waiting =>
  !!piece && typeof piece === 'object' && 'erases' in piece;

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Those of the tool put down, by photo. */
const left = new Map<string, readonly Waiting[]>();
const rests = new Map<string, number>();

const piecesOf = (photoId: string): readonly unknown[] =>
  heldTool(photoId) === ERASE
    ? (useTools.getState().hands[photoId]?.pieces ?? [])
    : [];

/** All that wait, the first first; those of the hand only once it is `done` with them. */
const waitingOn = (photoId: string, done = true): Waiting[] => [
  ...(left.get(photoId) ?? []),
  ...(done ? piecesOf(photoId).filter(isWaiting) : []),
];

/** Takes strokes out of what waits; they are seen on their way to the photo. */
function take(photoId: string, items: readonly Waiting[]) {
  const shown = items.map((item) => item.shown);
  cameStrokes(photoId, shown);
  comeStrokes(photoId, shown);
  const others = left.get(photoId)?.filter((each) => !items.includes(each));
  if (others?.length) left.set(photoId, others);
  else left.delete(photoId);
  if (piecesOf(photoId).some((each) => items.includes(each as Waiting))) {
    changePieces(photoId, (pieces) =>
      pieces.filter((each) => !items.includes(each as Waiting)),
    );
  }
}

const marginOf = ({ size }: Pick<Stroke, 'size'>) => {
  const { margin } = useRetouch.getState();
  return margin === 'brush' ? brushMargin(size) : margin;
};

/** How a stroke of the eraser shows: where it goes, and past that its margin. */
export const erasing = (stroke: Stroke, back: boolean): StrokeOnScreen => ({
  stroke,
  look: { kind: 'tint', margin: back ? 0 : marginOf(stroke) },
});

/** Which of `items` are on a hole not seen filled yet, or on one of them that is. */
function onUnseen(photoId: string, items: readonly Waiting[]): Waiting[] {
  const photo = photoOf(photoId);
  const unseen = unseenHoles(photoId);
  if (!photo || !unseen.size) return [];
  const frame = layerFrame(photo);
  const holes = fillSteps(photo).flatMap((step) =>
    holesOf(step, frame).filter((hole) => unseen.has(holeKey(step.id, hole))),
  );
  const pieceOf = ({ shown: { stroke } }: Waiting, i: number) =>
    strokePiece(withStrokeMargin(stroke, marginOf(stroke)), i, frame);
  const touched = holes.flatMap(({ pieces }) => pieces);
  const on: Waiting[] = [];
  let rest = items.map((item, i) => ({ item, piece: pieceOf(item, i) }));
  for (;;) {
    const next = rest.filter(({ piece }) =>
      touched.some((each) => piecesTouch(each, piece)),
    );
    if (!next.length) return items.filter((item) => on.includes(item));
    on.push(...next.map(({ item }) => item));
    touched.push(...next.map(({ piece }) => piece));
    rest = rest.filter((each) => !next.includes(each));
  }
}

/** What goes on the photo next: one that takes back, or those erased at once; null while they have to wait. */
function nextOf(photoId: string, all: boolean): Waiting[] | null {
  const items = waitingOn(photoId);
  const [first] = items;
  if (!first) return null;
  if (first.back) return [first];
  const same = ({ back, at, within }: Waiting) =>
    !back &&
    at.aim === first.at.aim &&
    at.blank === first.at.blank &&
    within === first.within;
  const end = items.findIndex((item) => !same(item));
  const run = end < 0 ? items : items.slice(0, end);
  if (all || !isErasing(photoId)) return run;
  const on = onUnseen(photoId, run);
  return on.length ? on : null;
}

/** The boxes where a photo is filled another way than `before`: its new holes, and all of the fills over them. */
function changedBoxes(before: PhotoDocument, photo: Photo): PixelBox[] {
  const frame = layerFrame(photo);
  const had = new Set(
    fillSteps(before).flatMap((step) =>
      saidHoles(step, frame).map(({ what }) => what),
    ),
  );
  const boxes: PixelBox[] = [];
  let over = false;
  for (const step of fillSteps(photo)) {
    const holes = saidHoles(step, frame);
    const fresh = holes.filter(({ what }) => !had.has(what));
    boxes.push(...(over ? holes : fresh).map(({ box }) => box));
    over ||= fresh.length > 0;
  }
  return boxes;
}

const boxOf = ({ shown: { stroke } }: Waiting, photo: Photo): PixelBox =>
  strokePiece(withStrokeMargin(stroke, marginOf(stroke)), 0, layerFrame(photo))
    .box;

/** Puts some that wait on the photo, one undo. */
async function put(photoId: string, items: Waiting[]) {
  const [{ back, at, within: selected }] = items;
  const before = photoOf(photoId);
  if (!before) return;
  take(photoId, items);
  const shown = items.map((item) => item.shown);
  const strokes = shown.map(({ stroke }) => stroke);
  try {
    const within = selected && (await insideOf(photoId, selected));
    if (
      selected &&
      (!within || !(await strokesInside(photoId, strokes, within)))
    ) {
      say(...OUTSIDE);
      return;
    }
    const outcome = await byHand(photoId, () =>
      back
        ? takeBackUnder(photoId, { kind: 'inpaint', stroke: strokes[0], at })
        : eraseUnder(photoId, {
            strokes,
            margin: useRetouch.getState().margin,
            fill: fillByNow(photoId),
            at,
            within,
            unseen: (key) => unseenHoles(photoId).has(key),
          }),
    );
    const photo = photoOf(photoId);
    if (outcome.done && photo) {
      layStrokes(photoId, shown);
      void showFirst(photoId, shown, [
        ...items.map((item) => boxOf(item, photo)),
        ...changedBoxes(before, photo),
      ]);
    } else if (!outcome.done && !toldChanged(outcome)) {
      if (outcome.problem.problem === 'too-wide') say(...TOO_WIDE);
      else if (back) sayNothingThere();
    }
  } finally {
    cameStrokes(photoId, shown);
  }
}

const running = new Map<string, Promise<void>>();

/** Puts what can go on the photo there; `all`: what waits for a fill to be seen too. */
async function go(photoId: string, all: boolean) {
  for (;;) {
    const items = nextOf(photoId, all);
    if (!items || !photoOf(photoId)) return;
    const fills = !items[0].back && fillByNow(photoId) === 'model';
    if (fills && !(await modelsHere(itemsOf('erase')))) {
      // Asked for where its options are; put down, there is nowhere to.
      if (heldTool(photoId) !== ERASE) {
        dropLeft(photoId);
        say(...NO_MODEL);
      } else void withThing(photoId, 'erase', () => void run(photoId));
      return;
    }
    // Some may be taken back meanwhile.
    const there = waitingOn(photoId);
    const still = items.filter((item) => there.includes(item));
    if (still.length) await put(photoId, still);
  }
}

function run(photoId: string, all = false): Promise<void> {
  clearTimeout(rests.get(photoId));
  rests.delete(photoId);
  const before = running.get(photoId) ?? Promise.resolve();
  const work = before
    .catch(() => {})
    .then(() => holdingLeave('bake', () => go(photoId, all)))
    .finally(() => {
      if (running.get(photoId) === work) running.delete(photoId);
    });
  running.set(photoId, work);
  return work;
}

/** The hand is back on the photo: what waits, waits on. */
export function holdRest(photoId: string) {
  clearTimeout(rests.get(photoId));
  rests.delete(photoId);
}

/** The hand let go: what waits goes once it rests. */
export function rest(photoId: string) {
  holdRest(photoId);
  if (gathers() || !waitingOn(photoId).length) return;
  rests.set(
    photoId,
    window.setTimeout(() => void run(photoId), REST),
  );
}

/** One stroke of the eraser, or one that takes back what it did. */
export function eraseStroke(photoId: string, stroke: Stroke, back: boolean) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const item: Waiting = {
    shown: erasing(stroke, back),
    erases: true,
    back,
    at: atNow(photoId),
    within: insideNow(photo.area),
  };
  addPiece(photoId, item);
  if (gathers()) return;
  if (back || onUnseen(photoId, [item]).length) void run(photoId);
  else rest(photoId);
}

/** All that was gathered, filled now. */
export const eraseGathered = (photoId: string) => run(photoId);

/** What waits as the tool is put down is filled all the same. */
export function finishErasing(photoId: string, pieces: readonly unknown[]) {
  const items = pieces.filter(isWaiting);
  if (!items.length) return;
  comeStrokes(
    photoId,
    items.map(({ shown }) => shown),
  );
  left.set(photoId, [...(left.get(photoId) ?? []), ...items]);
  void run(photoId);
}

// Something of a fill is seen: those apart from it go in.
onErasingSeen((photoId) => {
  if (!waitingOn(photoId, !gathers()).length || rests.has(photoId)) return;
  if (!isErasing(photoId)) void run(photoId);
});

/** What the tool left to be filled as it was put down is not wanted any more. */
function dropLeft(photoId: string) {
  cameStrokes(
    photoId,
    (left.get(photoId) ?? []).map(({ shown }) => shown),
  );
  left.delete(photoId);
}

// Stopped: what waited for it goes too.
onErasingStopped((photoId) => {
  holdRest(photoId);
  dropLeft(photoId);
  if (!gathers() && heldTool(photoId) === ERASE) dropPieces(photoId);
});

/** Lets the window go, by photo, while something painted there waits. */
const holds = new Map<string, () => void>();

// What waits is lost with the window: it asks before it goes.
useTools.subscribe(({ hands }, before) => {
  if (hands === before.hands) return;
  for (const id of new Set([...Object.keys(hands), ...holds.keys()])) {
    const waits = waitingOn(id).length > 0;
    if (waits && !holds.has(id)) {
      void holdingLeave(
        'bake',
        () => new Promise<void>((over) => holds.set(id, over)),
      );
    } else if (!waits) {
      holds.get(id)?.();
      holds.delete(id);
    }
  }
});

onSettle(async (photoId) => {
  if (waitingOn(photoId).length) await run(photoId, true);
  else await running.get(photoId);
});

/** Whether the photo has anywhere to erase now; says why not. */
export const eraseAim = (photo: Photo) => retouchOn(photo, atNow(photo.id));

export type { EraseBy };
