import {
  changeStroke,
  dropStroke,
  type EraseBy,
  eraseStrokesFlow,
  type FillMargin,
  layPatch,
  movePatch,
  moveSource,
  type PaintedOn,
  type PaintKind,
  type Patching,
  paintRetouch,
  type RetouchAim,
  retouchOn,
  shapePatch,
  sourceAsk,
  sourceAskOf,
  takeBackFlow,
} from '@photo/doc';
import type {
  Area,
  AreaOp,
  AreaShape,
  SourceFound,
  Stroke,
} from '@photo/engine';

import {
  commitFlow,
  type FlowOutcome,
  layerFrame,
  type Photo,
  photoPorts,
  pictureAspect,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Retouching a photo by hand, each stroke one undo: where it goes and what
 * it goes on with is told by the document (`retouch-place.ts`,
 * `erase.ts`), the same as for an agent.
 */

/** What strokes are aimed at, and whether there is no photo under the layers. */
export type RetouchAt = { aim: RetouchAim; blank: boolean };

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** What of the window a stroke's place is told with. */
export const seenOf = (photo: Photo) => ({
  frame: layerFrame(photo),
  pictureAspect,
});

/** One stroke that heals, copies or dodges, on the photo; null when it can't be there. */
export function strokePhoto(
  photoId: string,
  {
    kind,
    stroke,
    at,
    within = null,
  }: { kind: PaintKind; stroke: Stroke; at: RetouchAt; within?: Area | null },
): PaintedOn | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (now, others) =>
        paintRetouch(
          now,
          { kind, stroke, on: retouchOn(now, at), within },
          seenOf(now as Photo),
          others,
        ),
      ) ?? null
  );
}

/** Where a healing stroke that is to go on the photo copies from by itself; null when no place round it fits. */
export function findSourceFor(
  photoId: string,
  stroke: Stroke,
  at: RetouchAt,
): Promise<SourceFound | null> {
  const photo = photoOf(photoId);
  if (!photo) return Promise.resolve(null);
  return photoPorts(photoId).findSource(
    sourceAsk(photo, { stroke, on: retouchOn(photo, at) }, seenOf(photo)),
  );
}

/** The `place`-th best place for a stroke that is on the photo, put there; what it was. */
export async function findNextSource(
  photoId: string,
  on: PaintedOn,
  place: number,
): Promise<SourceFound | null> {
  const photo = photoOf(photoId);
  const ask = photo && sourceAskOf(photo, on, place, seenOf(photo));
  const found = ask && (await photoPorts(photoId).findSource(ask));
  if (!found) return null;
  usePhotoStore.getState().edit(photoId, (now) => moveSource(now, on, found));
  return found;
}

/** Moves where a stroke copies from; `key`: one after another, as a drag goes, is one undo. */
export const moveStrokeSource = (
  photoId: string,
  on: PaintedOn,
  from: { x: number; y: number },
  key?: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => moveSource(now, on, { from }, key));

/** One stroke taken off the photo. */
export const removeStroke = (photoId: string, on: PaintedOn) =>
  usePhotoStore.getState().edit(photoId, (now) => dropStroke(now, on));

/** One stroke changed another way. */
export const editStroke = (
  photoId: string,
  on: PaintedOn,
  change: (stroke: Stroke) => Stroke,
  label: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => changeStroke(now, on, change, { label }));

/** How strokes erase. */
export type EraseHow = {
  strokes: readonly Pick<Stroke, 'size' | 'points' | 'pressure'>[];
  margin: FillMargin;
  fill: EraseBy;
  at: RetouchAt;
  within?: Area | null;
  /** Whether a hole hasn't been seen filled yet. */
  unseen?: (key: string) => boolean;
};

/** What strokes are over taken away, and filled from round it: one undo. */
export async function eraseUnder(
  photoId: string,
  { at, ...how }: EraseHow,
): Promise<FlowOutcome<string[]>> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  return commitFlow(
    photoId,
    await eraseStrokesFlow(
      photo,
      { ...how, on: retouchOn(photo, at), pictureAspect },
      photoPorts(photoId),
    ),
  );
}

/** What a tool did taken back where a stroke goes: one undo. */
export async function takeBackUnder(
  photoId: string,
  {
    kind,
    stroke,
    at,
  }: {
    kind: PaintKind | 'inpaint' | 'patch';
    stroke: Pick<Stroke, 'size' | 'points' | 'soft' | 'pressure'>;
    at: RetouchAt;
  },
): Promise<FlowOutcome<string[]>> {
  const photo = photoOf(photoId);
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  return commitFlow(
    photoId,
    await takeBackFlow(
      photo,
      { kind, stroke, on: retouchOn(photo, at) },
      photoPorts(photoId),
    ),
  );
}

/** A place covered with the picture from another; its layer, or null when it can't be. */
export const patchPlace = (
  photoId: string,
  { at, ...patch }: Omit<Patching, 'on'> & { at: RetouchAt },
): string | null =>
  usePhotoStore
    .getState()
    .edit(photoId, (now, others) =>
      layPatch(
        now,
        { ...patch, on: retouchOn(now, at) },
        seenOf(now as Photo),
        others,
      ),
    ) ?? null;

/** Takes a patch from another place. */
export const movePatchTo = (
  photoId: string,
  stepId: string,
  by: { x: number; y: number },
  key?: string,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => movePatch(now, stepId, by, key));

/** Makes a patch larger or smaller by a shape. */
export const reshapePatch = (
  photoId: string,
  stepId: string,
  op: AreaOp,
  shape: AreaShape,
) =>
  usePhotoStore
    .getState()
    .edit(photoId, (now) => shapePatch(now, stepId, op, shape));
