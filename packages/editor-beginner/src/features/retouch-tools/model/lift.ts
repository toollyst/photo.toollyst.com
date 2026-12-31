import {
  isLift,
  type PatchMode,
  type PutDown,
  putDownAs,
  type Step,
} from '@photo/doc';
import {
  type CoverOf,
  dropPieces,
  itemsOf,
  layerFrame,
  modelsHere,
  movePatchTo,
  msg,
  overPatch,
  type Photo,
  patchPlace,
  stopFinding,
  useFinding,
  usePhotoStore,
  useTools,
  withThing,
} from '@photo/editor';
import {
  type Affine,
  type Area,
  affinePoint,
  type Cover,
  type Lifted,
  landingOf,
  type PixelBox,
  type Placement,
  type Size,
  type StrokeOnScreen,
} from '@photo/engine';
import { create } from 'zustand';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { atNow } from '../../../shared/model/stage/aim';
import { useMoving } from '../../../shared/model/stage/moving';
import { fillByNow, setFillBy } from '../../../shared/model/tools/area-work';
import {
  byHand,
  layStrokes,
  liftStrokes,
  paintLive,
} from '../../../shared/model/tools/strokes';
import { around, SIZES } from '../lib/turned';
import { shareOf, takeUp, usePatches } from './patch';
import { showFirst } from './show';
import { TOO_LARGE } from './words';

/*
 * What is selected taken off the photo and put down elsewhere: where the
 * hand has it, how large and how turned. It is one layer, and stays one
 * however often it is taken up again; what fills where it was is told by
 * the photo alone, not by where it goes, so it is filled once.
 */

/** How it is put down: how far away, in pixels of the photo, its size in % and its turn in °. */
export type Put = {
  by: XY;
  scaleX: number;
  scaleY: number;
  turn: number;
};

/** What is lifted: a layer's, or what isn't on one yet. */
export type LiftOn = { step: Step | null; area: Area; cover: CoverOf };

/** What to do with what isn't on a layer yet; left out, it is told by how it was selected. */
export const useNextLift = create<
  Partial<Pick<PutDown, 'match' | 'spare' | 'detail' | 'maskDecontaminate'>>
>(() => ({}));

/** What the tool does with a layer, or with the next. */
export const modeOf = (step: Step | null, mode: PatchMode): PatchMode =>
  step ? (isLift(step) ? (step.values.mode as PatchMode) : 'patch') : mode;

const numberOf = (step: Step, key: string, or: number) =>
  Number(step.values[key] ?? or);

export function putOf(step: Step | null, photo: Photo): Put {
  if (!step) return { by: { x: 0, y: 0 }, scaleX: 100, scaleY: 100, turn: 0 };
  const { width, height } = layerFrame(photo);
  const short = Math.min(width, height) / 100;
  return {
    by: {
      x: Math.round(numberOf(step, 'byX', 0) * short),
      y: Math.round(numberOf(step, 'byY', 0) * short),
    },
    scaleX: numberOf(step, 'scaleX', 100),
    scaleY: numberOf(step, 'scaleY', 100),
    turn: numberOf(step, 'turn', 0),
  };
}

/** Where the photo's pixels go as it is put down. */
export const goOf = (put: Put, { middle }: CoverOf, frame: Size): Affine =>
  landingOf(
    put,
    [middle.x * frame.width, middle.y * frame.height],
    [put.by.x, put.by.y],
  );

const middleOfBox = ({ box }: Cover, { width, height }: Size) => ({
  x: (box.x + box.width / 2) * width,
  y: (box.y + box.height / 2) * height,
});

/** The box round it where it is put down. */
export function placementOf(put: Put, cover: CoverOf, frame: Size): Placement {
  const at = affinePoint(goOf(put, cover, frame), middleOfBox(cover, frame));
  const width = (cover.box.width * Math.abs(put.scaleX)) / 100;
  const height = (cover.box.height * Math.abs(put.scaleY)) / 100;
  return {
    x: at.x / frame.width - width / 2,
    y: at.y / frame.height - height / 2,
    width,
    height,
    rotation: put.turn,
  };
}

/** So much of a photo at the most is moved. */
const MOST = 0.5;

const fine = (value: number) => Math.round(value * 100) / 100;

/** A size a box was given: the one it had when it is that still, mirrored as it was. */
function sizeOf(share: number, was: number): number {
  const size = Math.min(SIZES.most, Math.max(SIZES.least, share * 100));
  return Math.abs(size - Math.abs(was)) < 0.005
    ? was
    : fine(size) * (was < 0 ? -1 : 1);
}

/** How it is put down once its box is `placement`. */
export function putFrom(
  { x, y, width, height, rotation }: Placement,
  was: Put,
  cover: CoverOf,
  frame: Size,
): Put {
  const put = {
    scaleX: sizeOf(width / cover.box.width, was.scaleX),
    scaleY: sizeOf(height / cover.box.height, was.scaleY),
    turn:
      Math.abs(around(rotation - was.turn)) < 0.005
        ? was.turn
        : around(rotation),
  };
  const at = affinePoint(
    goOf({ ...put, by: { x: 0, y: 0 } }, cover, frame),
    middleOfBox(cover, frame),
  );
  return {
    ...put,
    by: {
      x: Math.round((x + width / 2) * frame.width - at.x),
      y: Math.round((y + height / 2) * frame.height - at.y),
    },
  };
}

export const samePut = (a: Put, b: Put) =>
  a.by.x === b.by.x &&
  a.by.y === b.by.y &&
  a.scaleX === b.scaleX &&
  a.scaleY === b.scaleY &&
  a.turn === b.turn;

type On = Omit<LiftOn, 'cover'>;

/** How far its light goes to what is round where it lands, %. `next`: what is said of what isn't on a layer yet, given where it is drawn. */
export const matchOf = (
  { step, area }: On,
  next = useNextLift.getState(),
): number =>
  step
    ? step.values.adapt === 'copy'
      ? 0
      : numberOf(step, 'match', 100)
    : (next.match ?? putDownAs(area).match);

/** How much of what was behind it its soft rim loses, %: what is lifted by a selection, as much as that does. */
export function fringeOf(
  photo: Photo,
  { step, area }: On,
  next = useNextLift.getState(),
): number {
  if (step) return numberOf(step, 'maskDecontaminate', 0);
  const gone = useTools.getState().hands[photo.id]?.pieces.length;
  const selected = gone ? 0 : photo.area?.decontaminate;
  return (
    next.maskDecontaminate ?? (selected || putDownAs(area).maskDecontaminate)
  );
}

/** How much more than where it was is filled, in % of the shorter side. */
export const spareOf = (
  { step, area }: On,
  next = useNextLift.getState(),
): number =>
  step ? numberOf(step, 'spare', 0) : (next.spare ?? putDownAs(area).spare);

/** How much of the photo's own texture goes over what the model draws where it was, 0–100. */
export const detailOf = (
  { step, area }: On,
  next = useNextLift.getState(),
): number =>
  step ? numberOf(step, 'detail', 0) : (next.detail ?? putDownAs(area).detail);

/** The photo without what is lifted, where that lies on it: of a layer that is there already. */
export type Without = {
  /** What of the photo it is lifted off. */
  off: Cover;
  /** The photo with where it was filled, and nothing put down; null while that isn't known. */
  filled: OffscreenCanvas | null;
  /** The photo as it was before. */
  before: OffscreenCanvas;
};

/** The box, in the photo's pixels, `by` more round what it covers. */
function pixelsRound(cover: Cover, frame: Size, by: number): PixelBox {
  const { x, y, width, height } = cover.box;
  return {
    x: Math.floor(x * frame.width - by),
    y: Math.floor(y * frame.height - by),
    width: Math.ceil(width * frame.width + 2 * by),
    height: Math.ceil(height * frame.height + 2 * by),
  };
}

/** The box round where it is put down, a little more for how it is smoothed. */
function landedRound(put: Put, cover: CoverOf, frame: Size): PixelBox {
  const go = goOf(put, cover, frame);
  const box = pixelsRound(cover, frame, 2);
  const at = [0, 1].flatMap((i) =>
    [0, 1].map((j) =>
      affinePoint(go, { x: box.x + i * box.width, y: box.y + j * box.height }),
    ),
  );
  const [xs, ys] = [at.map(({ x }) => x), at.map(({ y }) => y)];
  const [x, y] = [Math.min(...xs) - 2, Math.min(...ys) - 2].map(Math.floor);
  return {
    x,
    y,
    width: Math.ceil(Math.max(...xs)) + 2 - x,
    height: Math.ceil(Math.max(...ys)) + 2 - y,
  };
}

/** Where it was, with all round it that is filled. */
const holeOf = (on: LiftOn, frame: Size): PixelBox =>
  pixelsRound(
    on.cover,
    frame,
    (spareOf(on) * Math.min(frame.width, frame.height)) / 100 + 2,
  );

/** What is lifted as it shows while it is put down at `put`. */
export function liftedAt(
  photo: Photo,
  on: LiftOn,
  put: Put,
  /** Told where a layer has it already, and it is taken from there. */
  without: Without | null,
): StrokeOnScreen & { look: Lifted } {
  const frame = layerFrame(photo);
  const { step, cover } = on;
  const mode = modeOf(step, useMoving.getState().mode);
  const { x, y, width, height } = cover.box;
  const was = step && putOf(step, photo);
  return {
    cover,
    stroke: {
      erase: false,
      size: 0.0001,
      points: [x, y, x + width, y + height],
    },
    look: {
      kind: 'lifted',
      go: goOf(put, cover, frame),
      leaves: mode === 'move' && !without?.filled,
      match: matchOf(on) / 100,
      fringe: fringeOf(photo, on),
      ...(without && was
        ? {
            picture: without.off,
            cleared: {
              boxes: [holeOf(on, frame), landedRound(was, cover, frame)],
              picture: without.filled ?? without.before,
            },
          }
        : {}),
    },
    under: overPatch(photo, on, shareOf(put.by, photo), atNow(photo.id), mode),
    quiet: true,
  };
}

/** Put down while the model that fills where it was isn't here: it stays in the hand. */
type Waiting = { photoId: string; on: LiftOn; put: Put };
let waiting: Waiting | null = null;

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** It is where it was. */
export function letGo(photoId: string) {
  paintLive(photoId, null);
  usePatches.setState({ put: null });
}

/** What waits is as if it never was put down. */
function dropWaiting() {
  if (!waiting) return;
  const { photoId } = waiting;
  waiting = null;
  letGo(photoId);
}

useFinding.subscribe(({ now }) => {
  if (waiting && now?.thing !== 'erase') dropWaiting();
});

/** Fills from around it what waits for the model. */
export function fillAround(photoId: string) {
  setFillBy(photoId, 'texture');
  const now = waiting;
  waiting = null;
  stopFinding();
  if (now?.photoId === photoId) void putDown(photoId, now.on, now.put, null);
}

/**
 * Puts it down: on a layer of its own, or the one it is on. Where the model
 * that fills where it was isn't here, it is asked for first.
 */
export async function putDown(
  photoId: string,
  on: LiftOn,
  put: Put,
  without: Without | null,
  key?: string,
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const mode = modeOf(on.step, useMoving.getState().mode);
  if (!on.step && mode === 'move' && on.cover.share > MOST) {
    letGo(photoId);
    say(...TOO_LARGE);
    return;
  }
  const fill = fillByNow(photoId);
  if (!on.step && mode === 'move' && fill === 'model') {
    if (!(await modelsHere(itemsOf('erase')))) {
      // What waited before goes as this is asked for.
      void withThing(
        photoId,
        'erase',
        () => void putDown(photoId, on, put, null),
      );
      waiting = { photoId, on, put };
      usePatches.setState({ put });
      paintLive(photoId, liftedAt(photo, on, put, null));
      return;
    }
  }
  // Of a layer whose photo without it isn't there yet, the photo itself tells.
  const shown = !on.step || without ? liftedAt(photo, on, put, without) : null;
  if (shown) layStrokes(photoId, [shown]);
  letGo(photoId);
  const { steps } = photo;
  const by = shareOf(put.by, photo);
  const { scaleX, scaleY, turn } = put;
  const as = { scaleX, scaleY, turn };
  if (on.step) {
    const { id } = on.step;
    byHand(photoId, () => movePatchTo(photoId, id, by, { key, as }));
  } else {
    const made = byHand(photoId, () =>
      patchPlace(photoId, {
        shape: { kind: 'area', area: on.area },
        by,
        at: atNow(photoId),
        mode,
        as: {
          ...as,
          match: matchOf(on),
          maskDecontaminate: fringeOf(photo, on),
          spare: spareOf(on),
          detail: detailOf(on),
          fill,
        },
      }),
    );
    if (made) {
      dropPieces(photoId);
      takeUp(photoId, made);
    } else say(msg('Nothing changed'), msg('It couldn’t be laid there.'));
  }
  const now = photoOf(photoId);
  if (!shown) return;
  if (!now || now.steps === steps) {
    liftStrokes(photoId, [shown]);
    return;
  }
  // Seen filled as soon as its first, smaller picture is there.
  const { leaves } = shown.look as Lifted;
  if (leaves) {
    const still = {
      ...shown,
      look: { ...shown.look, leaves: false } as Lifted,
    };
    void showFirst(photoId, [shown], [holeOf(on, layerFrame(photo))], [still]);
  }
}
