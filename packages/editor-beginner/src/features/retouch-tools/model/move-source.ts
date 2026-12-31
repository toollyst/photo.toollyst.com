import {
  findNextSource,
  layerFrame,
  moveStrokeSource,
  msg,
  overStroke,
  type Photo,
  removeStroke,
  usePhotoStore,
} from '@photo/editor';
import type { Size, Stroke, StrokeOnScreen } from '@photo/engine';
import { create } from 'zustand';
import { say } from '../../../shared/lib/say';
import { dragOnStage, type XY } from '../../../shared/lib/stage/drag-on-stage';
import { atNow } from '../../../shared/model/stage/aim';
import {
  byHand,
  layStrokes,
  liftStrokes,
  paintLive,
} from '../../../shared/model/tools/strokes';
import { fromOf } from '../lib/marks';
import { type PickedStroke, pickedNow, pickStroke } from './marks';
import { HEAL, useRetouch } from './settings';

/*
 * Where a stroke that is on the photo copies from, moved: by its mark, the
 * arrow keys, or to the next place that fits. What it copies shows at once.
 */

/** Where the mark is while it is dragged, by photo. */
export const useMovingSource = create<
  Readonly<Record<string, { x: number; y: number } | undefined>>
>(() => ({}));

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const withFrom = (
  { from: _, found: _found, ...stroke }: Stroke,
  source: { from: XY; found?: number },
): Stroke => ({ ...stroke, ...source });

/** A stroke copies from there from now on: seen at once, one undo, or one with those of `key` before it. */
function moveTo(
  photoId: string,
  { on, stroke, kind, plane }: PickedStroke,
  source: { from: XY; found?: number },
  key?: string,
) {
  const photo = photoOf(photoId);
  if (!photo) return;
  const next = withFrom(stroke, source);
  const shown: StrokeOnScreen = {
    stroke: next,
    look: { kind: kind === HEAL ? 'heal' : 'copy', plane },
    under: overStroke(photo, kind, next, atNow(photoId), { plane }),
  };
  layStrokes(photoId, [shown]);
  const { steps } = photo;
  const { scope } = useRetouch.getState();
  const now = byHand(photoId, () => moveStrokeSource(photoId, on, source, key));
  // Over what was erased there, it is on another layer.
  if (now) pickStroke(photoId, now, scope === 'next');
  if (photoOf(photoId)?.steps === steps) liftStrokes(photoId, [shown]);
}

/** Follows a press on the mark of where the picked stroke copies from; false when it can't be. */
export function dragSource(
  event: React.PointerEvent<HTMLElement>,
  photoId: string,
  frame: Size,
): boolean {
  const picked = pickedNow(photoId);
  const from = picked && !picked.elsewhere && fromOf(picked.stroke, frame);
  if (!picked || !from) return false;
  const photo = photoOf(photoId);
  const { plane } = picked;
  const under =
    photo &&
    overStroke(photo, picked.kind, picked.stroke, atNow(photoId), { plane });
  let press: XY | null = null;
  let to = picked.stroke.from ?? { x: 0, y: 0 };
  let moved = false;
  return dragOnStage(event, {
    photoId,
    frame,
    slop: 0,
    move: ({ at }) => {
      press ??= at;
      moved ||= at.x !== press.x || at.y !== press.y;
      to = {
        x: (from.x + at.x - press.x) / frame.width,
        y: (from.y + at.y - press.y) / frame.height,
      };
      useMovingSource.setState({ [photoId]: to });
      paintLive(photoId, {
        stroke: withFrom(picked.stroke, { from: to }),
        look: { kind: 'copy', plane },
        under,
      });
    },
    end: (done) => {
      useMovingSource.setState({ [photoId]: undefined });
      paintLive(photoId, null);
      const now = pickedNow(photoId);
      if (done && moved && now) moveTo(photoId, now, { from: to });
    },
  });
}

/** Moves it by so many pixels; those one after another are one undo. */
export function nudgeSource(photoId: string, by: XY): boolean {
  const photo = photoOf(photoId);
  const picked = pickedNow(photoId);
  const from = picked?.stroke.from;
  if (!photo || !picked || !from || picked.elsewhere) return false;
  const frame = layerFrame(photo);
  moveTo(
    photoId,
    picked,
    {
      from: { x: from.x + by.x / frame.width, y: from.y + by.y / frame.height },
    },
    `source ${picked.on.stepId} ${picked.on.index}`,
  );
  return true;
}

let looking = false;

/** Copies from the next place that fits; back to `place` when given. */
export async function anotherPlace(photoId: string, place?: number) {
  const picked = pickedNow(photoId);
  if (!picked || picked.kind !== HEAL || picked.elsewhere || looking) return;
  looking = true;
  try {
    const next = place ?? (picked.stroke.found ?? 0) + 1;
    const found = await findNextSource(photoId, picked.on, next);
    const now = pickedNow(photoId);
    if (!now || now.stroke !== picked.stroke) return;
    if (found) moveTo(photoId, now, found);
    else {
      say(
        msg('Nothing round it fits'),
        msg(
          'Put it by hand: drag its mark, or hold ⌥ and click before you paint.',
        ),
      );
    }
  } finally {
    looking = false;
  }
}

/** Takes the picked stroke off the photo. */
export function removePicked(photoId: string): boolean {
  const picked = pickedNow(photoId);
  if (!picked) return false;
  pickStroke(photoId, null);
  removeStroke(photoId, picked.on);
  return true;
}
