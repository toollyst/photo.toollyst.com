import type { Edit, Mark, Step } from '@photo/doc';
import { healedBy, strokesOf } from '@photo/doc';
import {
  findSeen,
  layerFrame,
  type Photo,
  type Thing,
  usePhotoStore,
} from '@photo/editor';
import type { Size, Stroke } from '@photo/engine';
import { create } from 'zustand';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * Marks found on the photo and healed together (a face's blemishes, the
 * sensor's dust): healed as they are found, or left until a hand takes
 * them. What is healed is what strokes the layer has, so Undo and the rings
 * agree; all that is changed one after another is one undo. Each tool says
 * what it finds (`MarksKind`).
 */

/** What a tool finds and heals. */
export type MarksKind<M extends Mark = Mark> = {
  /** The tool's id; what is found goes by the same name while it is looked for. */
  tool: string;
  thing: Thing;
  /** How faint a mark is found, until it is said. */
  sensitivity: number;
  /** The layer it heals on. */
  step: (photo: Photo) => Step | undefined;
  /** Looks for every one, however faint; null when it said why there are none. */
  find: (photo: Photo) => Promise<{ marks: M[]; after: string | null } | null>;
  /** Those that stand out enough. */
  seen: <N extends M>(marks: readonly N[], sensitivity: number) => N[];
  /** Whether one is the person's own, left unless it is asked for. */
  isOwn?: (mark: M) => boolean;
  /** The stroke that heals one. */
  stroke: (mark: Mark) => Stroke;
  heal: (
    photo: Photo,
    how: { strokes: readonly Stroke[]; after: string | null },
    others: string[],
  ) => Edit<string | null> | null;
  /** As wide as one pressed is taken to be, of the shorter side, where none was found to go by. */
  pressed: number;
  /** Says that none stands out. */
  none: () => void;
};

type Looked = {
  marks: readonly Mark[];
  after: string | null;
  /** The steps it was found over: with others there, other marks. */
  under: readonly Step[];
};

type Of = {
  /** How faint a mark is found, 0–100. */
  sensitivity: number;
  /** The person's own are healed too. */
  own: boolean;
  looked: Readonly<Record<string, Looked | undefined>>;
  /** What a hand said of a mark, by its number, whatever the lines say. */
  chosen: Readonly<Record<string, Readonly<Record<number, boolean>>>>;
};

const START: Of = { sensitivity: 50, own: false, looked: {}, chosen: {} };

const useStore = create<Readonly<Record<string, Of | undefined>>>(() => ({}));

/** A tool's marks as they are now. */
const now = ({ tool, sensitivity }: MarksKind): Of =>
  useStore.getState()[tool] ?? { ...START, sensitivity };
const change = (kind: MarksKind, set: Partial<Of>) =>
  useStore.setState({ [kind.tool]: { ...now(kind), ...set } });

export const useSensitivity = ({ tool, sensitivity }: MarksKind) =>
  useStore((s) => s[tool]?.sensitivity ?? sensitivity);
export const useOwn = ({ tool }: MarksKind) =>
  useStore((s) => s[tool]?.own ?? false);
export const useLooked = ({ tool }: MarksKind, photoId: string) =>
  useStore((s) => s[tool]?.looked[photoId]);

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** The marks that stand out enough, each by its number. */
const seenOf = (
  kind: MarksKind,
  { marks }: Pick<Looked, 'marks'>,
  sensitivity: number,
) =>
  new Map(
    kind
      .seen(
        marks.map((mark, index) => ({ ...mark, index })),
        sensitivity,
      )
      .map((mark) => [mark.index, mark]),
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
let going: {
  tool: string;
  photoId: string;
  key: string;
  edit: string;
} | null = null;

/** Has these strokes on the layer: one undo with the change before it. */
function put(kind: MarksKind, photoId: string, strokes: readonly Stroke[]) {
  const looked = now(kind).looked[photoId];
  const { edit, undoStack } = usePhotoStore.getState();
  const last = undoStack[photoId]?.at(-1)?.id;
  const goes =
    going?.photoId === photoId &&
    going.tool === kind.tool &&
    going.edit === last;
  if (!goes) turns += 1;
  const key = goes && going ? going.key : `${kind.tool}:${turns}`;
  const did = edit(photoId, (photo, others) => {
    const next = kind.heal(
      photo,
      { strokes, after: looked?.after ?? null },
      others,
    );
    return next && { ...next, key, mergeAnyTime: true };
  });
  const made = usePhotoStore.getState().undoStack[photoId]?.at(-1)?.id;
  going = did && made ? { tool: kind.tool, photoId, key, edit: made } : going;
}

/** The strokes of the layer as the lines and the hand say now; those that heal no mark stay. */
function healAsSaid(kind: MarksKind, photoId: string) {
  const photo = photoOf(photoId);
  const { looked, chosen, sensitivity, own } = now(kind);
  const of = looked[photoId];
  if (!photo || !of) return;
  const frame = layerFrame(photo);
  const step = kind.step(photo);
  const strokes = step ? [...strokesOf(step)] : [];
  const seen = seenOf(kind, of, sensitivity);
  for (const [index, mark] of of.marks.entries()) {
    const its = seen.get(index);
    const wanted =
      chosen[photoId]?.[index] ?? (!!its && (own || !kind.isOwn?.(its)));
    const at = healedBy(strokes, mark, frame);
    if (wanted && at < 0) strokes.push(kind.stroke(mark));
    else if (!wanted && at >= 0) strokes.splice(at, 1);
  }
  put(kind, photoId, strokes);
}

/** Looks for the marks, and heals them when nothing was healed here before. */
export const lookForMarks = (kind: MarksKind, photoId: string) =>
  findSeen(photoId, kind.thing, kind.find, (found) => {
    const photo = found && photoOf(photoId);
    if (!photo) return;
    const { looked, chosen, sensitivity } = now(kind);
    change(kind, {
      looked: {
        ...looked,
        [photoId]: { ...found, under: underOf(photo, found.after) },
      },
      chosen: { ...chosen, [photoId]: {} },
    });
    if (kind.step(photo)) return;
    const seen = [...seenOf(kind, found, sensitivity).values()];
    if (seen.some((mark) => !kind.isOwn?.(mark))) healAsSaid(kind, photoId);
    else if (!seen.length) kind.none();
  });

/** Taken up, the tool looks, unless it did and nothing under it changed. */
export function takeMarks(kind: MarksKind, photoId: string) {
  const photo = photoOf(photoId);
  const looked = now(kind).looked[photoId];
  if (photo && looked && isStill(photo, looked)) return;
  void lookForMarks(kind, photoId);
}

/** Sets a line, and heals by it: what a hand said of a mark stays. */
export function setMarks(
  kind: MarksKind,
  photoId: string,
  set: Partial<Pick<Of, 'sensitivity' | 'own'>>,
) {
  change(kind, set);
  healAsSaid(kind, photoId);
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
  kind: MarksKind,
  photo: Photo,
  looked: Looked | undefined,
  sensitivity: number,
  frame: Size,
): Ring[] {
  const step = kind.step(photo);
  const strokes = step ? strokesOf(step) : [];
  const short = Math.min(frame.width, frame.height);
  const taken = new Set<number>();
  const rings: Ring[] = [];
  const at = ({ x, y }: XY) => ({ x: x * frame.width, y: y * frame.height });
  const seen = looked && seenOf(kind, looked, sensitivity);
  for (const [index, mark] of looked?.marks.entries() ?? []) {
    const heals = healedBy(strokes, mark, frame);
    if (heals >= 0) taken.add(heals);
    const its = seen?.get(index);
    if (!its && heals < 0) continue;
    rings.push({
      key: `mark ${index}`,
      at: at(mark),
      r: (mark.size * short * RING) / 2,
      on: heals >= 0,
      index,
      own: !!kind.isOwn?.(its ?? mark),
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
export function pressRing(
  kind: MarksKind,
  photoId: string,
  { index, on, at }: Ring,
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  if (index !== null) {
    const { chosen } = now(kind);
    change(kind, {
      chosen: {
        ...chosen,
        [photoId]: { ...chosen[photoId], [index]: !on },
      },
    });
    return healAsSaid(kind, photoId);
  }
  const step = kind.step(photo);
  const frame = layerFrame(photo);
  if (!step) return;
  put(
    kind,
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

/** Heals a place pressed (0–1), `r` of the picture's pixels round it when a hand drew a circle. */
export function pressPlace(
  kind: MarksKind,
  photoId: string,
  at: XY,
  r?: number,
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const { width, height } = layerFrame(photo);
  const sizes = (now(kind).looked[photoId]?.marks ?? [])
    .map(({ size }) => size)
    .sort((a, b) => a - b);
  const usual = sizes[sizes.length >> 1] ?? kind.pressed;
  const stroke = kind.stroke({
    ...at,
    size: r ? (2 * r) / Math.min(width, height) : usual,
  });
  const step = kind.step(photo);
  put(kind, photoId, [
    ...(step ? strokesOf(step) : []),
    r ? { ...stroke, size: (200 * r) / Math.min(width, height) } : stroke,
  ]);
}

/** Leaves the photo as it was. */
export function leaveMarks(kind: MarksKind, photoId: string) {
  const { chosen, looked } = now(kind);
  change(kind, {
    chosen: {
      ...chosen,
      [photoId]: Object.fromEntries(
        (looked[photoId]?.marks ?? []).map((_, index) => [index, false]),
      ),
    },
  });
  put(kind, photoId, []);
}
