import {
  BLEMISH_SENSITIVITY,
  type BlemishesFound,
  blemishStep,
  blemishStroke,
  findBlemishesFlow,
  healBlemishes,
  healedBy,
  type Step,
  strokesOf,
} from '@photo/doc';
import {
  findSeen,
  layerFrame,
  msg,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '@photo/editor';
import {
  type FaceBlemish,
  facesBlemishesAt,
  type Size,
  type Stroke,
} from '@photo/engine';
import { create } from 'zustand';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * The marks on the skin of the photo's faces: pimples and sores healed as
 * they are found, moles and freckles left until a hand takes them. What is
 * healed is what strokes the layer has, so Undo and the rings agree; all
 * that is changed one after another is one undo.
 */

type Looked = BlemishesFound & {
  /** The steps it was found over: with others there, other marks. */
  under: readonly Step[];
};

type State = {
  /** How faint a mark is found, 0–100. */
  sensitivity: number;
  /** Moles and freckles are healed too. */
  own: boolean;
  looked: Readonly<Record<string, Looked | undefined>>;
  /** What a hand said of a mark, by its number, whatever the lines say. */
  chosen: Readonly<Record<string, Readonly<Record<number, boolean>>>>;
};

export const useBlemishes = create<State>(() => ({
  sensitivity: BLEMISH_SENSITIVITY,
  own: false,
  looked: {},
  chosen: {},
}));

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

type Numbered = FaceBlemish & { index: number };

/** The marks that stand out enough, each with its number. */
const seenOf = (
  { marks }: Pick<BlemishesFound, 'marks'>,
  sensitivity: number,
): Numbered[] =>
  facesBlemishesAt(
    marks.map((mark, index) => ({ ...mark, index })),
    sensitivity,
  );

const underOf = (photo: Photo, after: string | null): readonly Step[] =>
  photo.steps.slice(0, photo.steps.findIndex(({ id }) => id === after) + 1);

/** Whether what was looked at is still what is under the healing. */
const isStill = (photo: Photo, { after, under }: Looked) => {
  const now = underOf(photo, after);
  return now.length === under.length && now.every((s, i) => s === under[i]);
};

let turns = 0;
/** The undo the changes of now go on with: its key, and its entry while it is the last. */
let going: { photoId: string; key: string; edit: string } | null = null;

/** Has these strokes on the layer: one undo with the change before it. */
function put(photoId: string, strokes: readonly Stroke[]) {
  const looked = useBlemishes.getState().looked[photoId];
  const { edit, undoStack } = usePhotoStore.getState();
  const last = undoStack[photoId]?.at(-1)?.id;
  const goes = going?.photoId === photoId && going.edit === last;
  if (!goes) turns += 1;
  const key = goes && going ? going.key : `blemishes:${turns}`;
  const did = edit(photoId, (photo, others) => {
    const next = healBlemishes(
      photo,
      { strokes, after: looked?.after ?? null },
      others,
    );
    return next && { ...next, key, mergeAnyTime: true };
  });
  const now = usePhotoStore.getState().undoStack[photoId]?.at(-1)?.id;
  going = did && now ? { photoId, key, edit: now } : going;
}

/** The strokes of the layer as the lines and the hand say now; those that heal no mark stay. */
function healAsSaid(photoId: string) {
  const photo = photoOf(photoId);
  const { looked, chosen, sensitivity, own } = useBlemishes.getState();
  const of = looked[photoId];
  if (!photo || !of) return;
  const frame = layerFrame(photo);
  const step = blemishStep(photo);
  const strokes = step ? [...strokesOf(step)] : [];
  const seen = new Map(
    seenOf(of, sensitivity).map((mark) => [mark.index, mark]),
  );
  for (const [index, mark] of of.marks.entries()) {
    const its = seen.get(index);
    const wanted =
      chosen[photoId]?.[index] ?? (!!its && (own || its.kind === 'sore'));
    const at = healedBy(strokes, mark, frame);
    if (wanted && at < 0) strokes.push(blemishStroke(mark));
    else if (!wanted && at >= 0) strokes.splice(at, 1);
  }
  put(photoId, strokes);
}

/** Looks for the marks, and heals the pimples and sores when nothing was healed here before. */
export const lookForBlemishes = (photoId: string) =>
  findSeen(
    photoId,
    'blemishes',
    (photo) => findBlemishesFlow(photo, photoPorts(photoId)),
    (found) => {
      if ('problem' in found) {
        say(msg('No face was found'), msg('Heal other skin with Heal.'));
        return;
      }
      const photo = photoOf(photoId);
      if (!photo) return;
      useBlemishes.setState(({ looked, chosen }) => ({
        looked: {
          ...looked,
          [photoId]: { ...found, under: underOf(photo, found.after) },
        },
        chosen: { ...chosen, [photoId]: {} },
      }));
      if (blemishStep(photo)) return;
      const { sensitivity } = useBlemishes.getState();
      const seen = seenOf(found, sensitivity);
      if (seen.some(({ kind }) => kind === 'sore')) healAsSaid(photoId);
      else if (!seen.length) {
        say(
          msg('No blemish stands out'),
          msg('Raise the sensitivity for fainter ones, or press one.'),
        );
      }
    },
  );

/** Taken up, the tool looks, unless it did and nothing under it changed. */
export function takeBlemishes(photoId: string) {
  const photo = photoOf(photoId);
  const looked = useBlemishes.getState().looked[photoId];
  if (photo && looked && isStill(photo, looked)) return;
  void lookForBlemishes(photoId);
}

/** Sets a line, and heals by it: what a hand said of a mark stays. */
export function setBlemishes(
  photoId: string,
  set: Partial<Pick<State, 'sensitivity' | 'own'>>,
) {
  useBlemishes.setState(set);
  healAsSaid(photoId);
}

/** A ring on the photo: a mark, or a place a hand healed. */
export type Ring = {
  key: string;
  at: XY;
  r: number;
  on: boolean;
  /** The mark's number; none for a place a hand pressed. */
  index: number | null;
  own: boolean;
};

/** What is marked on the photo, and whether it is healed. */
export function ringsOf(
  photo: Photo,
  looked: Looked | undefined,
  sensitivity: number,
  frame: Size,
): Ring[] {
  const step = blemishStep(photo);
  const strokes = step ? strokesOf(step) : [];
  const short = Math.min(frame.width, frame.height);
  const taken = new Set<number>();
  const rings: Ring[] = [];
  const at = ({ x, y }: XY) => ({ x: x * frame.width, y: y * frame.height });
  const seen = new Map(
    looked ? seenOf(looked, sensitivity).map((mark) => [mark.index, mark]) : [],
  );
  for (const [index, mark] of looked?.marks.entries() ?? []) {
    const heals = healedBy(strokes, mark, frame);
    if (heals >= 0) taken.add(heals);
    const its = seen.get(index);
    if (!its && heals < 0) continue;
    rings.push({
      key: `mark ${index}`,
      at: at(mark),
      r: (mark.size * short * RING) / 2,
      on: heals >= 0,
      index,
      own: (its ?? mark).kind === 'mole',
    });
  }
  for (const [i, { points, size }] of strokes.entries()) {
    if (taken.has(i) || points.length !== 2) continue;
    rings.push({
      key: `stroke ${points}`,
      at: at({ x: points[0], y: points[1] }),
      r: (size / 200) * short,
      on: true,
      index: null,
      own: false,
    });
  }
  return rings;
}

/** How much wider than a mark its ring is. */
const RING = 1.8;

/** Heals the mark of a ring, or leaves it as it was. */
export function pressRing(photoId: string, { index, on, at }: Ring) {
  const photo = photoOf(photoId);
  if (!photo) return;
  if (index !== null) {
    useBlemishes.setState(({ chosen }) => ({
      chosen: {
        ...chosen,
        [photoId]: { ...chosen[photoId], [index]: !on },
      },
    }));
    return healAsSaid(photoId);
  }
  const step = blemishStep(photo);
  const frame = layerFrame(photo);
  if (!step) return;
  put(
    photoId,
    strokesOf(step).filter(
      ({ points }) =>
        points.length !== 2 ||
        Math.hypot(
          points[0] * frame.width - at.x,
          points[1] * frame.height - at.y,
        ) > 0.5,
    ),
  );
}

/** As wide as a mark pressed is taken to be, of the shorter side, where none was found to go by. */
const PRESSED = 0.008;

/** Heals a place pressed (0–1), `r` of the picture's pixels round it when a hand drew a circle. */
export function pressSkin(photoId: string, at: XY, r?: number) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const { width, height } = layerFrame(photo);
  const sizes = (useBlemishes.getState().looked[photoId]?.marks ?? [])
    .map(({ size }) => size)
    .sort((a, b) => a - b);
  const usual = sizes[sizes.length >> 1] ?? PRESSED;
  const stroke = blemishStroke({
    ...at,
    size: r ? (2 * r) / Math.min(width, height) : usual,
  });
  const step = blemishStep(photo);
  put(photoId, [
    ...(step ? strokesOf(step) : []),
    r ? { ...stroke, size: (200 * r) / Math.min(width, height) } : stroke,
  ]);
}

/** Leaves the skin as it was. */
export function leaveBlemishes(photoId: string) {
  useBlemishes.setState(({ chosen, looked }) => ({
    chosen: {
      ...chosen,
      [photoId]: Object.fromEntries(
        (looked[photoId]?.marks ?? []).map((_, index) => [index, false]),
      ),
    },
  }));
  put(photoId, []);
}
