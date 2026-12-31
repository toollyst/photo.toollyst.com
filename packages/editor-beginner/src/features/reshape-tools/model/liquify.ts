import {
  boardOf,
  markedLayers,
  type RetouchOn,
  removeStep,
  type Step,
} from '@photo/doc';
import {
  type CoverOf,
  insideOf,
  msg,
  overBent,
  type Photo,
  pushedLayer,
  strokePhoto,
  usePhotoStore,
} from '@photo/editor';
import type { Area, Stroke } from '@photo/engine';

import { say } from '../../../shared/lib/say';
import { selectedLayer } from '../../../shared/model/layer-values';
import { atNow } from '../../../shared/model/stage/aim';
import { type Bending, told } from '../../../shared/model/tools/bending';
import {
  byHand,
  layBend,
  liftStrokes,
} from '../../../shared/model/tools/strokes';
import { LIQUIFY } from './settings';

/*
 * What a hand moves with liquify, put on the photo: each stroke one undo, on
 * the layer the one before it went on while that takes more.
 */

/** The strokes of a layer, the same ones for as long as they are. */
export const strokesIn = (step: Step | null | undefined): readonly Stroke[] =>
  Array.isArray(step?.values.strokes) ? (step.values.strokes as Stroke[]) : [];

/** How a layer's strokes are done: how much of them, and whether the photo's edges are held. */
export const howOf = ({ values }: Step) => ({
  amount: typeof values.amount === 'number' ? values.amount : 100,
  pinned: values.pinned !== false,
});

/** The layer liquify goes on with: the one its last stroke went on, while the next would too; null: a new one. */
export function liquifyLayer(
  photo: Photo,
  on: RetouchOn,
  within: Area | null,
): Step | null {
  const last = markedLayers(photo, LIQUIFY, on).at(-1);
  const stroke = strokesIn(last).at(-1);
  if (!last || !stroke) return null;
  const { pinned } = howOf(last);
  const goes = pushedLayer(photo, {
    stroke,
    at: atNow(photo.id),
    within,
    pinned,
  });
  return goes?.id === last.id ? last : null;
}

/** The layer a picture that is worked on alone is on, or itself. */
export const layerOn = (
  photo: Photo,
  { on, stepId }: RetouchOn,
): string | null => {
  const step = on === 'layer' && photo.steps.find(({ id }) => id === stepId);
  if (!step) return null;
  const board = boardOf(photo, step);
  return board && !board.adjusts && !board.passThrough ? board.id : step.id;
};

/** What the photo is bent by as it is, for a hand to go on with. */
export function bendingOf(
  photo: Photo,
  step: Step | null,
  {
    on,
    within,
    pinned,
    marks,
  }: {
    on: RetouchOn;
    within: CoverOf | null;
    /** Of a layer that isn't there yet. */
    pinned: boolean;
    marks: boolean;
  },
): Bending {
  const how = step ? howOf(step) : { amount: 100, pinned };
  return {
    stepId: step?.id ?? null,
    layer: layerOn(photo, on),
    within,
    over: overBent(photo, step, atNow(photo.id)),
    bend: {
      kind: 'strokes',
      strokes: strokesIn(step).map((stroke) => told(stroke)),
      live: null,
      rules: { sharp: true, pinned: how.pinned },
      amount: how.amount,
    },
    hand: null,
    marks,
  };
}

/** Puts a stroke on the photo; whether it is there. The stage goes on showing what the hand left until the photo is drawn so. */
export async function putPush(
  photoId: string,
  stroke: Stroke,
  { selected, pinned }: { selected: Area | null; pinned: boolean },
): Promise<boolean> {
  const at = atNow(photoId);
  layBend(photoId);
  try {
    const kept = selected && insideOf(photoId, selected);
    const within = kept instanceof Promise ? await kept : kept;
    if (
      (!selected || within) &&
      byHand(photoId, () =>
        strokePhoto(photoId, { kind: LIQUIFY, stroke, at, within, pinned }),
      )
    ) {
      return true;
    }
  } catch (error) {
    console.warn(error);
  }
  liftStrokes(photoId);
  say(
    msg('Nothing is moved'),
    msg('What is selected couldn’t be drawn. Try again.'),
  );
  return false;
}

/** Changes how a liquify layer does what it does; the stage shows it at once. */
export function setLiquify(
  photo: Photo,
  step: Step,
  values: { amount?: number; pinned?: boolean },
) {
  layBend(photo.id);
  byHand(photo.id, () => selectedLayer(photo, step).set(values));
}

/** Takes all a layer does back: one undo. */
export const undoAll = (photoId: string, stepId: string, label: string) =>
  usePhotoStore.getState().edit(photoId, (now) => {
    const gone = removeStep(
      now,
      now.steps.findIndex(({ id }) => id === stepId),
    );
    return gone && { ...gone, label };
  });
