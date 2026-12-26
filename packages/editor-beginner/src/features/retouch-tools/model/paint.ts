import { type PaintedOn, retouchOn, strokeMarks } from '@photo/doc';
import {
  addPiece,
  type Copying,
  changePieces,
  eraseInstead,
  findSourceFor,
  heldTool,
  holdingLeave,
  insideOf,
  layerFrame,
  letGoInsides,
  msg,
  onSettle,
  overStroke,
  type Photo,
  type RetouchAt,
  strokePhoto,
  strokesInside,
  takeBackUnder,
  toolOf,
  usePhotoStore,
  useTools,
} from '@photo/editor';
import type {
  Area,
  OtherOnScreen,
  Stroke,
  StrokeLook,
  StrokeOnScreen,
} from '@photo/engine';
import type { useFillBy } from '../../../shared/model/area-work';
import {
  byHand,
  cameStrokes,
  comeStrokes,
  layStrokes,
  liftStrokes,
} from '../../../shared/model/strokes';
import { say } from '../lib/say';
import { atNow } from './aim';
import { pickStroke } from './marks';
import {
  CLONE,
  HEAL,
  isPaintTool,
  type PaintTool,
  useRetouch,
} from './settings';
import { showFirst } from './show';
import { HELD_WORDS, OUTSIDE } from './words';

/*
 * What a hand paints with the tools that heal, copy and dodge, put on the
 * photo in the order it was painted, each one undo. A stroke that has to
 * look first (for a place that fits, or for what is selected) waits in the
 * hand, seen where it goes; Undo takes back the last that waits, and an
 * answer that comes for one taken back is for nothing.
 */

/** A stroke that waits. */
type Waiting = {
  shown: StrokeOnScreen;
  tool: PaintTool;
  at: RetouchAt;
  /** What was selected as it was painted: it is kept inside. */
  within: Area | null;
  back: boolean;
  copying: CopyingOf;
};

/** What a stroke copies when that isn't straight across its photo: another photo, its picture with it, or along a plane. */
export type CopyingOf = Copying & { other?: OtherOnScreen };

const isWaiting = (piece: unknown): piece is Waiting =>
  !!piece && typeof piece === 'object' && 'tool' in piece && 'shown' in piece;

/** Those of a tool that was put down, by photo. */
const left = new Map<string, readonly Waiting[]>();

const piecesOf = (photoId: string): readonly unknown[] =>
  isPaintTool(heldTool(photoId))
    ? (useTools.getState().hands[photoId]?.pieces ?? [])
    : [];

/** All that wait on a photo, the first first. */
const waitingOn = (photoId: string): Waiting[] => [
  ...(left.get(photoId) ?? []),
  ...piecesOf(photoId).filter(isWaiting),
];

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Takes a stroke out of what waits. */
function take(photoId: string, item: Waiting) {
  const others = left.get(photoId)?.filter((each) => each !== item);
  if (others?.length) left.set(photoId, others);
  else left.delete(photoId);
  cameStrokes(photoId, [item.shown]);
  if (piecesOf(photoId).includes(item)) {
    changePieces(photoId, (pieces) => pieces.filter((each) => each !== item));
  }
}

/** Whether a tool can paint where it is aimed; says why not. */
export function canPaint(photoId: string): boolean {
  const photo = photoOf(photoId);
  const held = photo && retouchOn(photo, atNow(photoId)).held;
  if (held) say(msg('Nothing is painted'), HELD_WORDS[held]);
  return !!photo && !held;
}

/** What a stroke shows as once it is let go of. */
const lookOf = (
  tool: PaintTool,
  { tone, range }: Stroke,
  { other, plane }: CopyingOf,
): StrokeLook =>
  tool === HEAL
    ? { kind: 'heal', other, plane }
    : tool === CLONE
      ? { kind: 'copy', other, plane }
      : { kind: 'tone', tone: tone ?? 'dodge', range: range ?? 'midtones' };

/** What a stroke says of itself, and what it shows as, once nothing is looked for any more. */
type Ready = { stroke: Stroke; within: Area | null; look: StrokeLook };

/** Looks for what a stroke needs; null when it can't be painted, which was said. */
async function ready(
  photoId: string,
  { shown: { stroke }, tool, at, within: selected, back, copying }: Waiting,
): Promise<Ready | null> {
  let look: StrokeLook = back
    ? { kind: 'tint' }
    : lookOf(tool, stroke, copying);
  let within: Area | null = null;
  if (selected && !back) {
    within = await insideOf(photoId, selected);
    if (!within || !(await strokesInside(photoId, [stroke], within))) {
      say(...OUTSIDE);
      return null;
    }
    // What of it is selected isn't told here: seen as the photo is drawn.
    look = { kind: 'tint' };
  }
  if (tool !== HEAL || stroke.from || back) return { stroke, within, look };
  try {
    const found = await findSourceFor(photoId, stroke, at);
    if (found) return { stroke: { ...stroke, ...found }, within, look };
  } catch (error) {
    // Painted all the same: a place is looked for as it is drawn.
    console.warn(error);
    return { stroke, within, look: { kind: 'tint' } };
  }
  say(
    msg('Nothing round it fits'),
    msg('No place near it can be copied there. Erase fills it instead.'),
  );
  return null;
}

/** Puts a stroke on the photo: seen at once, one undo. */
function put(photoId: string, item: Waiting, { stroke, within, look }: Ready) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const { tool, at, back, copying } = item;
  const { photoId: of, plane } = copying;
  const frame = layerFrame(photo);
  const under = back
    ? []
    : overStroke(photo, tool, stroke, at, { photoId: of, plane });
  const shown: StrokeOnScreen = { stroke, look, under };
  const { painted } = strokeMarks(tool, stroke, frame);
  layStrokes(photoId, [shown]);
  if (back) {
    void byHand(photoId, () =>
      takeBackUnder(photoId, { kind: tool, stroke, at }),
    ).then((outcome) => {
      if (outcome.done) return showFirst(photoId, [shown], painted);
      liftStrokes(photoId, [shown]);
      sayNothingThere();
      return undefined;
    });
    return;
  }
  const on = byHand(photoId, () =>
    strokePhoto(photoId, {
      kind: tool,
      stroke,
      at,
      within,
      copying: { photoId: of, plane },
    }),
  );
  if (!on) {
    liftStrokes(photoId, [shown]);
    return;
  }
  pickStroke(photoId, on, true);
  if (look.kind === 'tint') void showFirst(photoId, [shown], painted);
  else {
    const covered = under.flatMap((box) =>
      painted.flatMap((each) => meetOf(box, each) ?? []),
    );
    if (covered.length) {
      void showFirst(photoId, [shown], covered, [{ ...shown, quiet: true }]);
    }
  }
}

type Box = { x: number; y: number; width: number; height: number };
const meetOf = (a: Box, b: Box): Box | null => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
};

export const sayNothingThere = () =>
  say(
    msg('Nothing to take back there'),
    msg('This takes back what the same tool painted.'),
  );

/** Draws what is selected before the first stroke that is kept inside it. */
export function watchSelection(photoId: string, area: Area | null) {
  if (!area) return;
  void Promise.resolve(insideOf(photoId, area)).catch(() => {});
  return () => letGoInsides(photoId);
}

const running = new Map<string, Promise<void>>();

/** Puts what waits on the photo, one after another. */
function run(photoId: string): Promise<void> {
  const now = running.get(photoId);
  if (now) return now;
  const work = holdingLeave('bake', async () => {
    for (;;) {
      const [item] = waitingOn(photoId);
      if (!item || !photoOf(photoId)) break;
      const made = await ready(photoId, item).catch((error) => {
        console.warn(error);
        say(
          msg('Nothing is painted'),
          msg('What is selected couldn’t be drawn. Try again.'),
        );
        return null;
      });
      // Taken back meanwhile.
      if (!waitingOn(photoId).includes(item)) continue;
      take(photoId, item);
      if (made) put(photoId, item, made);
    }
    left.delete(photoId);
  }).finally(() => {
    running.delete(photoId);
    if (waitingOn(photoId).length) void run(photoId);
  });
  running.set(photoId, work);
  return work;
}

/** One stroke of a tool; it is on the photo at once, unless it or one before it has to look for something. */
export function paintStroke(
  photoId: string,
  tool: PaintTool,
  stroke: Stroke,
  back = false,
  copying: CopyingOf = {},
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const { inside } = useRetouch.getState();
  const within = (!back && inside && photo.area) || null;
  const item: Waiting = {
    shown: { stroke, look: { kind: 'tint' } },
    tool,
    at: atNow(photoId),
    within,
    back,
    copying,
  };
  const looks = !back && (!!within || (tool === HEAL && !stroke.from));
  if (!looks && !waitingOn(photoId).length) {
    put(photoId, item, {
      stroke,
      within: null,
      look: back ? { kind: 'tint' } : lookOf(tool, stroke, copying),
    });
    return;
  }
  addPiece(photoId, item);
  void run(photoId);
}

/** What waits as a tool is put down goes on the photo all the same. */
export function finishStrokes(photoId: string, pieces: readonly unknown[]) {
  const items = pieces.filter(isWaiting);
  if (!items.length) return;
  comeStrokes(
    photoId,
    items.map(({ shown }) => shown),
  );
  left.set(photoId, [...(left.get(photoId) ?? []), ...items]);
  void run(photoId);
}

// One taken back and brought again (Redo) waits again.
useTools.subscribe(({ hands }, before) => {
  if (hands === before.hands) return;
  for (const [id, { tool, pieces }] of Object.entries(hands)) {
    if (pieces.length && isPaintTool(tool) && !running.has(id)) void run(id);
  }
});

onSettle((photoId) =>
  waitingOn(photoId).length ? run(photoId) : running.get(photoId),
);

/** Whether a brush is so wide that what it is over is better erased: more than a twentieth of the photo's shorter side, by the brush alone. */
export const LARGE = 5;

/** Erases what a stroke healed, in its place. */
export async function eraseItInstead(
  photoId: string,
  on: PaintedOn,
  fill: ReturnType<typeof useFillBy>,
) {
  const outcome = await eraseInstead(photoId, on, {
    at: atNow(photoId),
    margin: useRetouch.getState().margin,
    fill,
  });
  if (outcome.done) pickStroke(photoId, null);
  return outcome;
}

/** Whether a tool is one of the retouching tools. */
export const isRetouching = (photoId: string) =>
  toolOf(heldTool(photoId))?.group === 'retouch';
