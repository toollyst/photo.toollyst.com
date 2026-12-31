import {
  isStepLocked,
  isStepOn,
  type PatchMode,
  type Step,
  selectedThing,
} from '@photo/doc';
import {
  addPiece,
  type CoverOf,
  dropPieces,
  layerFrame,
  movePatchTo,
  msg,
  overPatch,
  type Photo,
  patchPlace,
  reshapePatch,
  usePhotoStore,
  useTools,
} from '@photo/editor';
import type { Area, AreaOp, AreaShape } from '@photo/engine';
import { create } from 'zustand';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { atNow } from '../../../shared/model/stage/aim';
import { useMoving } from '../../../shared/model/stage/moving';
import {
  byHand,
  layStrokes,
  liftStrokes,
} from '../../../shared/model/tools/strokes';
import type { Put } from './lift';
import { planeNow } from './plane';

/*
 * The patch tool: what is gone round is covered with the picture from where
 * it is dragged to. What it goes round is the tool's own: what is selected
 * is where it starts, and stays selected. A patch laid is taken up again:
 * from another place, larger or smaller.
 */

/** A shape gone round with the tool, that waits for where it is taken from. */
type Piece = { op: AreaOp; shape: AreaShape };

type Patches = {
  /** The patch taken up, by photo. */
  up: Readonly<Record<string, string | undefined>>;
  /** What going round does to what is there. */
  op: 'replace' | 'add' | 'subtract';
  /** Where the one under the hand is taken from, in pixels away. */
  by: XY | null;
  /** How what is lifted is held, or put down while it waits to be. */
  put: Put | null;
};

export const usePatches = create<Patches>(() => ({
  up: {},
  op: 'replace',
  by: null,
  put: null,
}));

export const takeUp = (photoId: string, stepId: string | null) =>
  usePatches.setState(({ up }) => ({
    up: { ...up, [photoId]: stepId ?? undefined },
  }));

/** The patch taken up is let go of: the next is one of its own. */
export function dropPatch(photoId: string) {
  takeUp(photoId, null);
  dropPieces(photoId);
}

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** A patch that shows and can be changed. */
export const patchIn = (
  photo: Photo,
  stepId: string | undefined,
): Step | null => {
  const step = photo.steps.find(({ id }) => id === stepId);
  return step?.toolId === 'layer:patch' &&
    isStepOn(photo, step) &&
    !isStepLocked(photo, step)
    ? step
    : null;
};

/** The patch picked in the list is the one in hand as the tool is taken, unless it is taken for what is selected of the photo. */
export function takePatch(photoId: string) {
  const { selected } = useMoving.getState();
  useMoving.setState({ selected: null });
  usePatches.setState({ op: 'replace', put: null });
  const photo = photoOf(photoId);
  const step = photo && patchIn(photo, selectedThing(photo)?.id);
  if (!step || selected === photoId) {
    takeUp(photoId, null);
    return;
  }
  takeUp(photoId, step.id);
  useMoving.setState({ mode: step.values.mode as PatchMode });
}

/** What a patch covers. */
export const areaOfPatch = (step: Step): Area | null =>
  step.values.mask === 'area' ? (step.values.maskSelection as Area) : null;

/** What the tool went round, that isn't laid yet. */
export const areaOfPieces = (pieces: readonly unknown[]): Area | null =>
  pieces.length
    ? {
        parts: (pieces as readonly Piece[]).map(({ op, shape }) => ({
          op,
          shape,
        })),
        feather: 0,
        invert: false,
      }
    : null;

/** How far a patch is taken from, in pixels. */
export function byOf(step: Step, photo: Photo): XY {
  const { width, height } = layerFrame(photo);
  const short = Math.min(width, height) / 100;
  return {
    x: Number(step.values.byX ?? 0) * short,
    y: Number(step.values.byY ?? 0) * short,
  };
}

/** So many pixels as the layer keeps them, in % of the shorter side. */
export const shareOf = (by: XY, photo: Photo): XY => {
  const { width, height } = layerFrame(photo);
  const short = Math.min(width, height) / 100;
  return { x: by.x / short, y: by.y / short };
};

/** What the tool is on now: the patch taken up, else what it went round, else what is selected (`inside`). */
export type OnPatch = { step: Step | null; area: Area | null };

export function onPatchNow(photo: Photo, selected: Area | null): OnPatch {
  const step = patchIn(photo, usePatches.getState().up[photo.id]);
  if (step) return { step, area: areaOfPatch(step) };
  const own = areaOfPieces(useTools.getState().hands[photo.id]?.pieces ?? []);
  return { step: null, area: own ?? selected };
}

/** Goes round something: a place of its own, or that much more or less of what is there. */
export function goRound(
  photoId: string,
  points: readonly XY[],
  op: 'replace' | AreaOp,
  on: OnPatch,
) {
  const shape: AreaShape = {
    kind: 'lasso',
    path: [{ closed: true, points: [...points] }],
  };
  if (op !== 'replace' && on.step) {
    reshapePatch(photoId, on.step.id, op, shape);
    return;
  }
  const pieces = useTools.getState().hands[photoId]?.pieces ?? [];
  if (op === 'replace') {
    takeUp(photoId, null);
    dropPieces(photoId);
    addPiece(photoId, { op: 'add', shape });
    return;
  }
  if (!pieces.length && on.area) {
    addPiece(photoId, { op: 'add', shape: { kind: 'area', area: on.area } });
  }
  addPiece(photoId, {
    op: pieces.length || on.area ? op : 'add',
    shape,
  });
}

/** What a patch shows as while it is dragged, and until it is drawn: along a plane from its middle. */
export const coveredFrom = (cover: CoverOf, by: XY, photo: Photo) => {
  const { width, height } = layerFrame(photo);
  const { x, y } = cover.box;
  const { middle } = cover;
  const right = x + cover.box.width;
  const bottom = y + cover.box.height;
  return {
    cover,
    stroke: {
      erase: false,
      // The box round it, by its corners: nothing past them.
      size: 0.0001,
      points: [middle.x, middle.y, x, y, right, bottom],
      from: { x: middle.x + by.x / width, y: middle.y + by.y / height },
    },
  };
};

/** What is laid over a patch taken from `by` pixels away: it doesn't cover that. */
export const overHand = (photo: Photo, { step, area }: OnPatch, by: XY) =>
  area
    ? overPatch(photo, { step, area }, shareOf(by, photo), atNow(photo.id))
    : [];

/** Lets go of it `by` pixels away: laid there, or a patch taken from there now. */
export function letGo(photo: Photo, on: OnPatch, cover: CoverOf, by: XY) {
  const { id } = photo;
  const how = shareOf(by, photo);
  const plane = planeNow(id);
  const shown = {
    ...coveredFrom(cover, by, photo),
    look: { kind: 'heal', plane } as const,
    under: overHand(photo, on, by),
  };
  layStrokes(id, [shown]);
  const { steps } = photo;
  if (on.step) {
    const { step } = on;
    byHand(id, () => movePatchTo(id, step.id, how));
  } else if (on.area) {
    const { area } = on;
    const made = byHand(id, () =>
      patchPlace(id, {
        shape: { kind: 'area', area },
        by: how,
        at: atNow(id),
        plane,
      }),
    );
    if (made) {
      dropPieces(id);
      takeUp(id, made);
    } else {
      say(msg('Nothing changed'), msg('It couldn’t be laid there.'));
    }
  }
  if (photoOf(id)?.steps === steps) liftStrokes(id, [shown]);
}

/** Moves where the patch taken up is taken from by so many pixels; one after another are one undo. */
export function nudgePatch(photoId: string, by: XY): boolean {
  const photo = photoOf(photoId);
  const step = photo && patchIn(photo, usePatches.getState().up[photoId]);
  if (!photo || !step) return false;
  const now = byOf(step, photo);
  movePatchTo(
    photoId,
    step.id,
    shareOf({ x: now.x + by.x, y: now.y + by.y }, photo),
    { key: `patch ${step.id}` },
  );
  return true;
}
